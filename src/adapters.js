import { isIPv4 } from 'node:net';
import { promisify } from 'node:util';

export function validatePoints(points) {
  if (!Array.isArray(points) || !points.length) throw new Error('No points configured');
  const ids = new Set();
  const valid = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;
  for (const p of points) {
    if (typeof p?.id !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(p.id) ||
        ids.has(p.id) || !isIPv4(p.host) ||
        !valid(p.rack, 0, 255) || !valid(p.slot, 0, 255) ||
        !valid(p.db, 1, 65535) || !valid(p.offset, 0, 65532)) {
      throw new Error('Invalid point or duplicate point ID');
    }
    ids.add(p.id);
  }
  return points;
}

export async function readS7(client, point) {
  const connect = promisify(client.ConnectTo.bind(client));
  const read = promisify(client.DBRead.bind(client));
  await connect(point.host, point.rack, point.slot);
  try {
    return await read(point.db, point.offset, 4);
  } finally {
    client.Disconnect();
  }
}

export async function saveMySQL(pool, { id, sampledAt, temperatureC }) {
  const [result] = await pool.execute(
    'INSERT INTO temperature_readings (point_id, sampled_at, temperature_c) VALUES (?, ?, ?)',
    [id, sampledAt, temperatureC]
  );
  if (result.affectedRows !== 1) throw new Error('Expected one inserted reading');
}
