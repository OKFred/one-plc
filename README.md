# one-plc

**English** · [简体中文](./README.zh-CN.md)

A Node.js temperature collector for cold rooms. It reads one Siemens S7 REAL per measurement point, decodes the temperature in Celsius and records it in MySQL. Run the offline example to see how it handles a freezing room, a reading of exactly zero and a chilled room.

This standalone edition extracts the polling logic from an S7-200 SMART prototype. All examples use synthetic data. The original site's configuration, readings and HTTP service are excluded.

## Try it offline

Use Node.js 20.12 or newer. No package installation, credentials or hardware are needed for this path.

```sh
git clone https://github.com/OKFred/one-plc.git
cd one-plc
npm run demo
npm test
```

The demo runs one round and prints three simulated readings.

```text
demo-a -18.25 °C
demo-b 0.00 °C
demo-c 3.25 °C
```

## How it works

1. The [S7 adapter](./src/adapters.js) opens a connection for one configured point, reads four bytes from a data block and closes the connection. It only reads from the PLC.
2. The [polling loop](./src/poll.js) decodes a big-endian 32-bit float and rounds it to two decimal places. It accepts 0 °C and rejects malformed or non-finite values.
3. The collector writes the point ID, UTC collection time and temperature using a parameterised insert. The [table](./schema.sql) is indexed by point and time.
4. A failed read or insert reports the point ID and the failed stage. Other points still run. With `--repeat`, the next round starts 60 seconds **after** the current round finishes. Missed readings are not buffered or replayed.

## Optional equipment setup

Use an authorised test environment. The offline demo ignores local PLC and database configuration. Live mode reads the configured devices and **inserts rows into MySQL**.

1. Install the optional drivers with `npm install --no-save node-snap7@1.0.7 mysql2@3`. The [S7 driver](https://github.com/mathiask88/node-snap7) is a native module. Check compatibility with your OS, Node.js version and build toolchain.
2. Apply [schema.sql](./schema.sql) to a test database. Copy [.env.example](./.env.example) to `.env` and fill in the four MySQL settings. The collector only needs insert access to the table.
3. Copy [points.example.json](./points.example.json) to `points.local.json`. Replace the documentation address and example offsets with the approved values for your test equipment. Keep both local files out of Git.

| Field | Meaning |
| --- | --- |
| `id` | Unique point label, 1–64 ASCII letters, digits, underscores or hyphens |
| `host` | PLC IPv4 address |
| `rack`, `slot` | Connection parameters for the configured controller |
| `db`, `offset` | Data block number and byte offset of a four-byte REAL in °C |

Read every point once. A failed point gives the command a non-zero exit status.

```sh
node --env-file=.env src/cli.js --live
```

To keep polling, add `--repeat`. Press Ctrl+C to stop after the current point.

## Verification

[Offline tests](./test/poll.test.js) cover decoding, configuration checks, connection cleanup, insert results, failure isolation and scheduling. They use simulated data and test doubles. This edition has not been validated against a physical PLC or a live MySQL instance.
