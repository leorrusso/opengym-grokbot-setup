#!/bin/bash
# Runs the openGym MCP server (stdio) on a remote machine over SSH, so an MCP
# client such as Grok Bot can use it as a stdio connector.
#
# Configuration (environment, or a .env next to this script):
#   OPENGYM_SSH_HOST    remote host
#   OPENGYM_SSH_USER    remote ssh user
#   OPENGYM_SSH_KEY     path to the ssh private key
#   OPENGYM_REMOTE_CMD  command on the remote that starts the MCP server
#
# stdout is reserved for MCP JSON-RPC; diagnostics go to stderr.

set -u
HERE="$(cd "$(dirname "$0")" && pwd)"
if [ -f "$HERE/../.env" ]; then set -a; . "$HERE/../.env"; set +a; fi

: "${OPENGYM_SSH_HOST:?set OPENGYM_SSH_HOST}"
: "${OPENGYM_SSH_USER:?set OPENGYM_SSH_USER}"
OPENGYM_SSH_KEY="${OPENGYM_SSH_KEY:-}"
OPENGYM_REMOTE_CMD="${OPENGYM_REMOTE_CMD:-/opt/opengym-mcp/run-mcp.sh}"

SSH=(ssh -o ConnectTimeout=20 -o ServerAliveInterval=30 -o BatchMode=yes -o RequestTTY=no -o LogLevel=ERROR)
[ -n "$OPENGYM_SSH_KEY" ] && SSH+=(-i "$OPENGYM_SSH_KEY")
SSH+=("$OPENGYM_SSH_USER@$OPENGYM_SSH_HOST" "$OPENGYM_REMOTE_CMD")

# The first SSH connection can time out on a busy host; retry a few times.
for i in 1 2 3 4; do
  "${SSH[@]}"
  ec=$?
  if [ "$ec" -ne 255 ] || [ "$i" -eq 4 ]; then
    exit "$ec"
  fi
  echo "opengym-mcp-ssh: ssh failed (try $i/4), retrying" >&2
  sleep 2
done
