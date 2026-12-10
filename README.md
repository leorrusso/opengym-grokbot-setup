# opengym-grokbot-setup

How I self-host [openGym](https://github.com/DuarteSantos8/openGym), connect its MCP server to **Grok Bot** as an MCP connector, run a **Personal Trainer agent** on top of it, and migrate workout history from an older database into openGym.

> **Credit.** openGym, including its MCP server (`mcp/`), is an open-source project by **Duarte Santos**, licensed under the **GNU AGPL v3.0**. This repository contains **none** of openGym's code. It only documents a setup around it and ships small helper scripts I wrote. Please get openGym from the upstream project: <https://github.com/DuarteSantos8/openGym>.

## What's inside

| Path | What it is |
|---|---|
| [docs/hosting.md](docs/hosting.md) | Self-hosting openGym on a VPS with Docker and HTTPS |
| [docs/grok-bot-connector.md](docs/grok-bot-connector.md) | Exposing the openGym MCP server to Grok Bot (local stdio, or remote over SSH) |
| [agents/personal-trainer.md](agents/personal-trainer.md) | The Personal Trainer agent profile: role, rules, tool usage |
| [docs/migration.md](docs/migration.md) | Migrating workout history and a plan from a legacy database |
| [migration/](migration/) | Generic export script, read-only SQL, example mapping, fictional sample data |
| [scripts/opengym-mcp-ssh.sh](scripts/opengym-mcp-ssh.sh) | Stdio-over-SSH wrapper so a remote MCP client can reach the server |
| [.env.example](.env.example) | Every setting the scripts read, with placeholder values |

## Architecture

```mermaid
flowchart LR
  subgraph User
    Phone["Phone / browser<br/>openGym web app"]
  end

  subgraph VPS["Self-hosted server (Docker)"]
    Web["openGym web<br/>(nginx)"]
    API["openGym API"]
    Data[("./data<br/>profile JSON")]
    MCP["openGym MCP server<br/>(stdio)"]
  end

  subgraph GB["Grok Bot"]
    Conn["MCP connector<br/>stdio over SSH"]
    PT["Personal Trainer agent"]
    Coord["Coordinator agent"]
  end

  Phone -- HTTPS --> Web --> API --> Data
  MCP -- reads --> Data
  MCP -- "log_workout (paired token)" --> API
  Conn -- SSH --> MCP
  PT <--> Conn
  Coord --> PT
```

- **Read path:** the MCP server reads the profile JSON that the API writes, so its numbers match the app's Stats screen.
- **Write path:** `log_workout` goes through the API with a paired-session token, so it does not race with phone sync.
- **Remote use:** Grok Bot runs the stdio server through SSH, so the MCP server stays next to the data and nothing new is exposed to the internet.

## MCP tools used by the Personal Trainer

These tools come from openGym's MCP server (not included here):

| Tool | Use |
|---|---|
| `list_routines`, `get_routine` | See saved routines and what each one prescribes |
| `preview_session` | See what the next session will actually open with after progression |
| `get_week_plan`, `get_programme` | See the weekly plan and programme blocks |
| `list_workouts`, `get_workout` | Review recent sessions set by set |
| `get_bodyweight` | Body-weight trend against the goal |
| `estimate_1rm` | Estimated one-rep max and trend |
| `muscle_balance` | Which muscles are trained or neglected |
| `log_workout` | Log a session the user describes (write; only when asked) |

## Quick start

1. Host openGym: [docs/hosting.md](docs/hosting.md).
2. Connect it to Grok Bot: [docs/grok-bot-connector.md](docs/grok-bot-connector.md).
3. Create the Personal Trainer agent from [agents/personal-trainer.md](agents/personal-trainer.md).
4. Optional: migrate old history with [docs/migration.md](docs/migration.md).

Try the migration on the fictional sample:

```bash
cd migration
node export.mjs                                   # dry run on samples/sample-dump.json
node export.mjs --out out --write                 # write the import files
```

## Security notes

- Never commit `.env`, pairing tokens, SSH keys or exported workout data. They are in `.gitignore`.
- The pairing token for `log_workout` is a full sign-in to your openGym profile. Treat it like a password.
- Keep the MCP server off the public internet; reach it over SSH or a private network.

## License

The files in this repository are MIT licensed, copyright (c) 2026 Leonardo Russo. See [LICENSE](LICENSE).
openGym itself is AGPL-3.0, copyright Duarte Santos, and is not distributed here. See [NOTICE.md](NOTICE.md).
