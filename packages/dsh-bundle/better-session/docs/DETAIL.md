# Session persistence

Stores sessions in an RDB instead of the official JSONL files (sqlite by default, postgres optional) and adds branching with in-place editing on the same data plane.

## What it adds

- Sessions (events, projections, queries, and search) live in an RDB, by default at `<DSH_HOME>/sessions/sessions.sqlite`.
- Message actions and a conversation manager: edit, undo, retry, and fork.
- Replaces the official JSONL persistence, the json KV backend, sqlite query and search, the projection cache, and the storage-domain backend.

## Usage

Works once enabled: sqlite is the default.

To change the backend, edit the `config` of the `better-session` row in this profile's `cordis.patch.yml`. An override replaces the complete config rather than merging, so write each dialect in full:

- sqlite: `type: sqlite`, with optional `path`, `journalMode`, and `busyTimeout`.
- postgres: `type: postgres`, requires `connectionString`, with optional `schema` and `preparedSessionCacheSize`.
- Paths under `<DSH_HOME>` must be `!!js` expressions (such as `path: !!js dshHomePath('sessions', 'dsh.sqlite')`); a literal path only exists on the machine that wrote the config.

## Limits

- postgres needs a reachable database; sqlite ships built in.
- One persistence implementation per data plane: enabling this plugin disables the official JSONL implementation.
- Disabling this plugin returns to the official JSONL persistence; sessions already in the RDB are not migrated back.
