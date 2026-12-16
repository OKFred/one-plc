import { setTimeout as sleep } from 'node:timers/promises';

// One S7 REAL occupies exactly four bytes. Zero is a valid cold-room reading.
export function decodeTemperature(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length !== 4) {
    throw new TypeError('Expected four bytes for an S7 REAL');
  }
  const value = bytes.readFloatBE(0);
  if (!Number.isFinite(value)) throw new RangeError('Non-finite temperature');
  return Number(value.toFixed(2));
}

export async function pollOnce({ points, read, save, onError, signal }) {
  let failures = 0;
  for (const point of points) {
    if (signal?.aborted) break;
    let stage = 'read';
    try {
      const temperatureC = decodeTemperature(await read(point));
      const sampledAt = new Date();
      stage = 'save';
      await save({ id: point.id, sampledAt, temperatureC });
    } catch (error) {
      failures++;
      onError(point.id, stage, error);
    }
  }
  return failures;
}

// Wait after a complete round, so a slow read cannot start a second round.
export async function poll(source, { repeat = false, delay = sleep } = {}) {
  do {
    const failures = await pollOnce(source);
    if (!repeat || source.signal?.aborted) return failures;
    try {
      await delay(60_000, undefined, { signal: source.signal });
    } catch (error) {
      if (error.name === 'AbortError' && source.signal?.aborted) return failures;
      throw error;
    }
  } while (!source.signal?.aborted);
  return 0;
}
