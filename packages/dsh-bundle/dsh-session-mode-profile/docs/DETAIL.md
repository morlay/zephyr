# Session modes

Session modes, grouped tool descriptions, and a prompt channel: a mode is data (persona, tool / skill / policy lists, and injection switches) scoped to one session.

## What it adds

- Switch modes inside a session: the mode decides that session's persona, available tools and skills, policy, and injection switches.
- A tool description surface: a resident block of signatures and an on-demand group list, where `describe_tool({ group })` returns a group's signatures and admits it.
- A language reminder: when the model answers in a language other than Chinese, the next step injects one reminder (enabled by the mode field `languageReminder`, else the deployment default).

## Usage

After enabling, pick a mode from the session's mode panel; applying a mode to a session is a field-level override stored once per session in the `session_mode` storage domain.

Mode lists can be overridden by `<DSH_HOME>/modes/*.toml`; without them the built-in list applies. Headless deployments can drop the REST endpoint row.

## Limits

- PTC switches on from a runtime fact (whether `run_code` is in the model-facing tool catalog), not from a mode switch.
- Disabling the plugin returns to the upstream default tool description and prompt surface; per-session overrides already written are no longer read.
