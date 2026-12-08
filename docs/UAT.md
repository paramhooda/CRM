# Running Progression CRM for UAT

One Linux server with Docker runs the whole thing: a Postgres container and the app container. The app migrates
the database on every start and seeds it once, when it is empty: the lookups (business units, Sub BUs, OEMs…), the
Progression people and the two example approval rules (switched off). No demo accounts, contacts or deals.

## 1. Server

- Ubuntu 22.04 or 24.04 (2 vCPU, 4 GB RAM, 20 GB disk is plenty for 30 people), Docker Engine with the Compose
  plugin (`docker compose version` works), and `git`.
- A DNS name for the CRM (for example `crm.progression.in`) pointing at the server.
- Ports 80 and 443 open from the office network; nothing else. The database is never published on the server.

## 2. First start

```
git clone <repository> crm && cd crm
cp .env.example .env
```

Edit `.env`:

| Variable | Set it to |
|---|---|
| `POSTGRES_PASSWORD` | a long random password (also inside `DATABASE_URL`, which the app container builds itself) |
| `SEED_DEMO_DATA` | `false` |
| `SEED_PASSWORD` | the temporary password every person starts with (blank = `Progression@123`) |
| `COOKIE_SECURE` | `true` once the reverse proxy serves HTTPS (section 4); `false` only while testing over plain HTTP |
| `OPENAI_API_KEY` | blank; the assistant can be switched on later under Admin → Settings |

Then:

```
docker compose -f docker-compose.yml up -d --build
docker compose -f docker-compose.yml logs -f app      # until "Starting Progression CRM on :3000"
curl -s http://localhost:3000/api/v1/health             # {"status":"ok","db":"up"}
```

`-f docker-compose.yml` matters on the server: without it Compose also reads `docker-compose.override.yml`, the
developer file that publishes Postgres on the host.

## 3. First sign-in

Every person in the hierarchy exists already (`prisma/seed/data/people.ts`: the admin, Vivek, the two team leads
and their teams, presales and purchase), each with the temporary password and a forced change at first sign-in.

1. Sign in as `admin@progression.com` with the temporary password; the app asks for a new one.
2. Admin → Users: deactivate anyone who should not have access, fix names and titles, add people who are
   missing (New user sets a temporary password and the same forced change). Admin → Team structure shows the
   sales heads and their teams as a tree; change who a person reports to there.
3. Admin → Master data: business units, Sub BUs and OEMs are the owner's to extend. A deal line is an OEM, a BU,
   a Sub BU and a description; purchase costs third-party lines, presales costs own-IP lines on the BOQ.
4. Tell each tester their email and the temporary password. Ten wrong passwords lock an account for 15 minutes;
   an admin can reset a password from Admin → Users.

The demo sign-in buttons never show while `SEED_DEMO_DATA=false`.

## 4. HTTPS

The app listens on plain HTTP on port 3000 inside the container (published on the host). Put a reverse proxy
with a certificate in front of it (Caddy is the shortest route; nginx with certbot works the same way) and set
`COOKIE_SECURE=true` in `.env`, then `docker compose -f docker-compose.yml up -d`.

`/etc/caddy/Caddyfile`:

```
crm.progression.in {
    reverse_proxy localhost:3000
}
```

Caddy sets `X-Forwarded-For`, which the sign-in rate limit reads; any other proxy must set it too, and the app
must not be reachable except through the proxy (bind port 3000 to `127.0.0.1` in `docker-compose.yml` once the
proxy is in place: `"127.0.0.1:${APP_PORT:-3000}:3000"`).

## 5. Day to day

| Task | Command |
|---|---|
| Logs | `docker compose -f docker-compose.yml logs -f app` |
| Health | `curl -s https://crm.progression.in/api/v1/health` |
| Update to a new build | `git pull && docker compose -f docker-compose.yml up -d --build` (migrations run on start; nothing is re-seeded) |
| Backup | `docker compose -f docker-compose.yml exec -T db pg_dump -U crm -Fc crm > crm-$(date +%F).dump` (nightly in cron; copy the file off the server) |
| Restore | `docker compose -f docker-compose.yml exec -T db pg_restore -U crm -d crm --clean --if-exists < crm-YYYY-MM-DD.dump` |
| Start over | `docker compose -f docker-compose.yml down -v` wipes the database; the next start seeds it again |

Uploaded documents live in the database (not on disk), so the dump is the whole backup.

## 6. Switched off until configured

- **Email** (proposals from the deal): Admin → Settings → Email, an SMTP server and sender. Until then "Send
  proposal" offers download and "Mark as sent".
- **Assistant** (Draft with AI, document import, deal brief): Admin → Settings → Assistant, an OpenAI key.
- **Zoho Books** (actual billings on the target cards): Admin → Settings → Zoho Books.
- **Approval rules**: the two examples ship switched off; Admin → Approval rules.
- **Targets**: Targets → each sales person's card, by a team lead or the admin.

## 7. Known limits

- One app container. The sign-in rate limit and the assistant throttle live in that process, so run exactly one.
- The app trusts the first `X-Forwarded-For` address for the sign-in lockout; keep port 3000 behind the proxy.
- Password reset is by an admin (Admin → Users → Reset password); there is no email reset.
