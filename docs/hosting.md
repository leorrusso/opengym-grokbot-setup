# Hosting openGym

openGym runs as two small containers: a web server that serves the app and an API that stores each profile as JSON in a `./data` folder. The upstream [self-hosting guide](https://github.com/DuarteSantos8/openGym/blob/main/docs/SELF_HOSTING.md) is the reference; this page is the short version I use on a VPS.

## 1. Start the stack

```bash
git clone https://github.com/DuarteSantos8/openGym
cd openGym
cp .env.example .env      # set the public URL / RP_ID as the upstream guide explains
docker compose pull
docker compose up -d
```

A platform such as Coolify, Dokploy or plain Docker Compose all work. Keep the `./data` volume on persistent storage.

## 2. HTTPS

Passkeys need HTTPS on anything other than `localhost`. Put openGym behind a reverse proxy (Traefik, Caddy, nginx) or a tunnel (Cloudflare Tunnel, Tailscale Serve) and use your own domain, for example `https://gym.example.com`.

## 3. Create a profile

Open the site, create a profile with a passkey and pick your unit (kg or lb).

## 4. Backups

- In the app: **Settings → Data & backup → Export backup**.
- On the server: snapshot the `./data` volume regularly.

## 5. The MCP server

The MCP server lives in the upstream `mcp/` folder. It is optional, runs over stdio and reads the same `./data` folder. See [grok-bot-connector.md](grok-bot-connector.md).
