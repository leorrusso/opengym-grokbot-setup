# Connecting openGym to Grok Bot as an MCP connector

openGym's MCP server speaks **stdio**: the client starts it as a process and talks over stdin/stdout. Grok Bot can use a stdio MCP server as a custom connector. There are two layouts.

## A. The MCP server runs where the data is, and Grok Bot reaches it over SSH

This is the layout I use: openGym runs on a VPS, and Grok Bot runs the MCP server there through an SSH command. Nothing new is opened to the internet.

```mermaid
sequenceDiagram
  participant GB as Grok Bot (connector)
  participant W as scripts/opengym-mcp-ssh.sh
  participant S as Server (SSH)
  participant M as openGym MCP server
  GB->>W: start stdio
  W->>S: ssh user@server "run MCP"
  S->>M: docker run node ... mcp/src/index.js
  M-->>GB: JSON-RPC over stdio (through SSH)
```

1. On the server, clone openGym and install the MCP dependencies:
   ```bash
   git clone https://github.com/DuarteSantos8/openGym /opt/openGym
   cd /opt/openGym/mcp && npm install
   ```
2. Create `/opt/opengym-mcp/run-mcp.sh` on the server. One option is to run it in a Node container with the data folder mounted read-only:
   ```bash
   #!/bin/bash
   set -a; [ -f /root/.opengym-mcp.env ] && . /root/.opengym-mcp.env; set +a
   exec docker run --rm -i --pull=never \
     -v /opt/openGym:/app:ro \
     -v /path/to/openGym/data:/data:ro \
     -e OPENGYM_DATA=/data \
     -e OPENGYM_URL -e OPENGYM_TOKEN \
     -w /app/mcp node:22-alpine node src/index.js
   ```
   Keep `OPENGYM_URL` and `OPENGYM_TOKEN` in a root-only env file (`chmod 600`), never in the script.
3. Copy [`scripts/opengym-mcp-ssh.sh`](../scripts/opengym-mcp-ssh.sh) to the machine where Grok Bot runs, and set the SSH variables from [`.env.example`](../.env.example).
4. In Grok Bot, add a custom MCP connector whose command is that wrapper script. The connector then lists the openGym tools.

Anything the wrapper prints to **stdout** would break the MCP stream, so all diagnostics go to **stderr**.

## B. The MCP server runs on the same machine

Point the connector at Node directly:

```jsonc
{
  "command": "node",
  "args": ["/absolute/path/to/openGym/mcp/src/index.js"],
  "env": { "OPENGYM_DATA": "/absolute/path/to/openGym/data" }
}
```

## Enabling writes (`log_workout`)

1. In the openGym app: **Settings → Account → Pair the mobile app**. It shows a one-time code.
2. Exchange the code for a token with the upstream script:
   ```bash
   node /opt/openGym/mcp/scripts/pair.mjs https://gym.example.com ABCD-1234
   ```
3. Store `OPENGYM_URL` and `OPENGYM_TOKEN` in the server's env file.

The token is a full sign-in to your profile and lasts about 90 days. To revoke it, use **Sign out everywhere**.

## Checking it works

Ask the agent: *"List my routines"* or *"What did I train this week?"*. If the tools do not appear, run the wrapper by hand in a terminal: it should wait silently for JSON-RPC on stdin, and errors show on stderr.
