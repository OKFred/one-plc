import assert from 'node:assert/strict';
import test from 'node:test';
import { decodeTemperature, poll, pollOnce } from '../src/poll.js';
import { readS7, saveMySQL, validatePoints } from '../src/adapters.js';

const point = { id: 'demo-a', host: '192.0.2.1', rack: 0, slot: 1, db: 1, offset: 0 };

test('decode a big-endian REAL, including zero and negative temperatures', () => {
  assert.equal(decodeTemperature(Buffer.from('c1920000', 'hex')), -18.25);
  assert.equal(decodeTemperature(Buffer.alloc(4)), 0);
  const value = Buffer.alloc(4);
  value.writeFloatBE(3.126);
  assert.equal(decodeTemperature(value), 3.13);
});

test('reject short, long, NaN and infinite payloads', () => {
  for (const hex of ['0000', '0000000000', '7fc00000', '7f800000', 'ff800000']) {
    assert.throws(() => decodeTemperature(Buffer.from(hex, 'hex')));
  }
});

test('validate point IDs and offsets before connecting', () => {
  assert.deepEqual(validatePoints([point]), [point]);
  assert.throws(() => validatePoints([point, point]));
  assert.throws(() => validatePoints([]));
  for (const invalid of [{ offset: -1 }, { offset: 1.5 }, { host: '' }, { id: '' }]) {
    assert.throws(() => validatePoints([{ ...point, ...invalid }]));
  }
});

test('read exactly one REAL and close the connection even on a read error', async () => {
  for (const error of [null, new Error('read failed')]) {
    let closed = 0;
    const client = {
      ConnectTo(host, rack, slot, done) {
        assert.deepEqual([host, rack, slot], [point.host, 0, 1]);
        done(null);
      },
      DBRead(db, offset, bytes, done) {
        assert.deepEqual([db, offset, bytes], [1, 0, 4]);
        done(error, Buffer.alloc(4));
      },
      Disconnect() { closed++; }
    };
    if (error) await assert.rejects(readS7(client, point), /read failed/);
    else assert.equal(decodeTemperature(await readS7(client, point)), 0);
    assert.equal(closed, 1);
  }
});

test('a read failure or a failed insert does not skip later points', async () => {
  const errors = [];
  const saved = [];
  const failures = await pollOnce({
    points: [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
    read: p => Buffer.alloc(p.id === 'a' ? 1 : 4),
    save: async row => {
      if (row.id === 'b') throw new Error('database unavailable');
      saved.push(row.temperatureC);
    },
    onError: (id, stage) => errors.push([id, stage])
  });
  assert.equal(failures, 2);
  assert.deepEqual(errors, [['a', 'read'], ['b', 'save']]);
  assert.deepEqual(saved, [0]);
});

test('insert with bound values and verify that one row was saved', async () => {
  const row = { id: point.id, sampledAt: new Date(0), temperatureC: 0 };
  const pool = {
    async execute(sql, values) {
      assert.match(sql, /VALUES \(\?, \?, \?\)/);
      assert.deepEqual(values, [row.id, row.sampledAt, 0]);
      return [{ affectedRows: 1 }];
    }
  };
  await saveMySQL(pool, row);
  await assert.rejects(saveMySQL({ execute: async () => [{ affectedRows: 0 }] }, row));
});

test('wait after a completed round and stop without another read', async () => {
  const controller = new AbortController();
  const events = [];
  await poll({
    points: [point],
    read: () => { events.push('read'); return Buffer.alloc(4); },
    save: async () => { await Promise.resolve(); events.push('saved'); },
    onError: assert.fail,
    signal: controller.signal
  }, {
    repeat: true,
    delay: async ms => {
      events.push(ms);
      controller.abort();
    }
  });
  assert.deepEqual(events, ['read', 'saved', 60000]);
});
