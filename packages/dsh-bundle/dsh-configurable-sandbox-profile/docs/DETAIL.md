# Configurable sandbox

Replaces the process sandbox and file fence, layering extra writable roots, read-only roots, and denied paths on the official semantics; the rules come from `sandbox.toml` in the data directory.

## What it adds

- Both tokens, the process sandbox (`ctx.sandbox`) and the file fence (`ctx.fs`), switch to this implementation together.
- One rule per line: `rw <path>` adds a writable root, `r- <path>` is read-only, and `-- <path>` denies reads and writes; paths support `{{ env.X }}` and globs.

## Usage

First launch writes a default `<DSH_HOME>/sandbox.toml`, with entries resolved to this machine's `HOME` and `XDG_*` paths. Edits take effect after a restart: there is no settings page and no hot reload.

- `rw {{ env.XDG_CACHE_HOME }}` adds a writable root.
- `r- {{ env.XDG_CONFIG_HOME }}` adds a read-only root.
- `-- **/*.pem` denies reads and writes.

A broken toml does not stop the host: the file is read as having no rules, and one warning names the file and the fault.

## Limits

- The subprocess side degrades per platform: macOS expresses every rule; bwrap uses read-only mounts and literal-path masking; Landlock and Windows ACLs cannot express subpath rules; each rule the platform cannot express logs a warning naming it.
- Paths under `/dev` follow device intent (the exception list is in the package README).
- Disabling the plugin returns to the official sandbox semantics, and `sandbox.toml` no longer applies.
