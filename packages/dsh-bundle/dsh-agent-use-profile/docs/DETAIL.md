# Browser and desktop use

Registers `agent-browser` and `agent-desktop` as MCP servers on the connector surface, so the agent can drive a browser and desktop applications.

## What it adds

- Two connectors, `agent_browser` and `agent_desktop`, listed in the Connectors group of the Plugins section in Settings.
- The tools come from those MCP servers; the plugin itself implements no tool.

## Usage

Install both bins on the machine before enabling: `agent-browser` for the browser and `agent-desktop` for the desktop.

A missing bin does not stop the host: the connection failure follows the upstream default, so the row activates without tools.
To change `command`, `args`, or `env`, edit the `config` of the `agent-use` row in this profile.

## Limits

- Each row registers its own server, so tool names do not shadow each other.
- Disabling the plugin removes both connectors and their tools.
