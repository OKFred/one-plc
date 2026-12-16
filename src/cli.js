import { readFile } from 'node:fs/promises';
import { poll } from './poll.js';
import { readS7, saveMySQL, validatePoints } from './adapters.js';

const flags = new Set(process.argv.slice(2));
const live = flags.has('--live');
const repeat = flags.has('--repeat');
const controller = new AbortController();

function demoSource() {
  return {
    points: [
      { id: 'demo-a', hex: 'c1920000' },
      { id: 'demo-b', hex: '00000000' },
      { id: 'demo-c', hex: '40500000' }
    ],
    read: point => Buffer.from(point.hex, 'hex'),
    save: ({ id, temperatureC }) => console.log(id, temperatureC.toFixed(2), '°C')
  };
}

async function liveSource() {
  const env = process.env;
  for (const key of ['MYSQL_HOST', 'MYSQL_USER', 'MYSQL_PASSWORD', 'MYSQL_DATABASE']) {
    if (!env[key]) throw new Error('Missing ' + key);
  }
  const points = validatePoints(JSON.parse(await readFile('points.local.json', 'utf8')));
  const { default: snap7 } = await import('node-snap7');
  const { default: mysql } = await import('mysql2/promise');
  const pool = mysql.createPool({
    host: env.MYSQL_HOST, user: env.MYSQL_USER,
    password: env.MYSQL_PASSWORD, database: env.MYSQL_DATABASE,
    timezone: 'Z', connectionLimit: 1
  });
  return {
    points,
    read: point => readS7(new snap7.S7Client(), point),
    save: row => saveMySQL(pool, row),
    close: () => pool.end()
  };
}

async function main() {
  if ([...flags].some(flag => flag !== '--live' && flag !== '--repeat')) {
    throw new Error('Usage: node src/cli.js [--live] [--repeat]');
  }
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.once(signal, () => controller.abort());
  }
  const source = live ? await liveSource() : demoSource();
  try {
    const failures = await poll({
      ...source,
      signal: controller.signal,
      onError(id, stage) { console.error(id, stage, 'failed'); }
    }, { repeat });
    if (failures) process.exitCode = 1;
  } finally {
    await source.close?.();
  }
}

main().catch(error => {
  console.error('Cannot start collector:', error.code ?? error.name);
  if (/^(Missing MYSQL_|Invalid point|No points|Usage:)/.test(error.message)) {
    console.error(error.message);
  }
  process.exitCode = 1;
});
