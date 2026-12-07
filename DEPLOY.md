# Deploying KYB to one server

One AWS EC2 `t3.small` (Ubuntu, 2 GB RAM, 2 GB swap) runs three containers from
`docker-compose.yml`:

| Service | Image | Port | Memory cap | Job |
|---|---|---|---|---|
| `caddy` | `caddy:2-alpine` | 80, 443 (public) | 128 MB | HTTPS certificate, routing, no access log |
| `web` | `Dockerfile.web` (Next.js 16, standalone) | 3000 (internal) | 640 MB | The website |
| `api` | `Dockerfile.api` (FastAPI, one worker) | 8000 (internal) | 512 MB | Companies House checks, sanctions, feedback, waitlist |

Only Caddy publishes ports. Caddy sends `/v1/*` and `/health` to the API and everything
else to the website. The website calls the API from its own server.

## 1. Files the server needs that git does not contain

Everything in git comes with `git clone`/`git pull`, including `data/*.json` such as the
scoring data and `data/retention.json`. These files are git-ignored, so they must be created
on the server, or copied from your computer:

| Path | What it is | How to get it on the server |
|---|---|---|
| `.env.api` | API secrets and settings (Companies House key, backup count) | Created by `setup-server.sh` from `.env.api.example`, then filled in by hand. Never copy it into git. |
| `.env.web` | Website settings, the website's API key, and the domain | Created by `setup-server.sh` from `.env.web.example`, then filled in by hand. Never copy it into git. |
| `data/sanctions/` | The UK Sanctions List (`UK-Sanctions-List.xml`, `index.json`, `meta.json`) | Downloaded on the server with `deploy/update-sanctions.sh` (see section 3). Refreshed weekly by cron. |
| `.data/` | SQLite databases: API keys (hashed), feedback, waitlist | Created on first use. A new server starts empty; do not copy the laptop copy unless you need its keys or data. |
| `.cache/` | SQLite cache of Companies House responses (24 hours) | Created on first use. Never copy it. |
| `backups/` | Timestamped backups made by `backup-sqlite.sh` | Created by the backup job. |
| Caddy certificates | Docker named volume `caddy_data` | Created automatically on first start. |

The `.env` file on your computer is for local development and is not used on the server.

The two settings files are split on purpose: the Companies House key is in `.env.api`, which only
the API container reads. The website container reads `.env.web`, which has no Companies House key.

## 2. Server setup (once)

1. **DNS.** Point `gelvo.co.uk` and `www.gelvo.co.uk` (A records, DNS only, no proxy) and the old
   DuckDNS name at the server's public IP. Open the EC2 security group for TCP 22, 80 and 443 only. Caddy needs
   port 80 reachable to get the certificate.
2. **Install.** On the server, as the normal Ubuntu user:
   ```bash
   git clone https://github.com/ahmedafzal98/kyb.git ~/KYB
   cd ~/KYB
   sudo ./deploy/setup-server.sh
   ```
   The script installs Docker and the Compose plugin, adds 2 GB of swap, allows only ports
   22, 80 and 443 through `ufw`, keeps system logs (journald) for 30 days, and creates the
   host folders with the owner the containers use (UID 10001). It is safe to run again.
   Log out and back in afterwards so the `docker` group applies.
3. **Settings.** Edit two files (both mode 600):
   - `.env.api`: `COMPANIES_HOUSE_API_KEY`, your Companies House key. Optional: the
     `KYB_ALERT_*` settings (see "Email alerts" below).
   - `.env.web`:
     - `KYB_DOMAIN`: the main domain (`gelvo.co.uk`), without `https://`. Caddy reads it from
       here. `www.` plus this name redirects to it, so give `www` its own DNS record too.
     - `KYB_OLD_DOMAIN`: the previous address (the DuckDNS name). It only redirects (301) to
       `KYB_DOMAIN`. Keep its DNS record pointing at the server.
     - `KYB_SITE_URL`: `https://` plus `KYB_DOMAIN`. It is baked into the website at build time,
       so set it before the first build.
     - `KYB_API_KEY`: leave empty for now; it is filled in in step 5.

   The `.env.api.example` and `.env.web.example` files list every variable, and what is secret
   is marked in each.

## 3. Sanctions list

`deploy/update-sanctions.sh` runs `python main.py sanctions update` in a container. That
downloads the official list from `https://sanctionslist.fcdo.gov.uk/docs/UK-Sanctions-List.xml`
into `./data/sanctions/`. It then builds the index and writes `meta.json`. The API keeps the
list in memory, so the script restarts the API afterwards, and it prints the API's `/health`
reply.

- First time: run `./deploy/update-sanctions.sh` before the first check. Until the list exists,
  `/health` reports `"available": false`, and reports carry a note to run the update.
- Weekly: cron runs it every Monday at 04:00 (see `deploy/crontab.example`).
- The list is about a few megabytes; the update needs outbound HTTPS to gov.uk.

## 4. Build and start

```bash
cd ~/KYB
docker compose --env-file .env.web build      # the website build takes a few minutes
docker compose --env-file .env.web up -d
```

The first build uses swap heavily. If the build is killed, check `free -h`, then run it again.

## 5. Create the website's API key

The website sends this key to the API. Create it once, put the printed value into
`KYB_API_KEY` in `.env.web`, then restart the website:

```bash
docker compose --env-file .env.web run --rm --no-deps api python main.py apikey create website
# copy the key shown, paste it into .env.web as KYB_API_KEY=...
docker compose --env-file .env.web up -d web
```

The key is shown only once; the server keeps only its hash. If it is lost, create a new key
and delete the old one with `main.py apikey delete`.

### Email alerts (optional)

The API can send a short plain-text email to `hello@gelvo.co.uk` when someone joins the waitlist
or answers the feedback question. It shows the time, the option chosen and, for the waitlist,
the visitor's email address; for feedback, the comment. Set these in `.env.api` (all are in
`.env.api.example` with comments):

- `KYB_ALERT_SMTP_HOST`, `KYB_ALERT_SMTP_PORT` (587 uses STARTTLS, 465 uses SSL; default 587)
- `KYB_ALERT_SMTP_USER`, `KYB_ALERT_SMTP_PASSWORD` (the password is a secret)
- `KYB_ALERT_TO` (who receives it) and `KYB_ALERT_FROM` (the sender address)

Alerts are sent only when the host, `KYB_ALERT_TO` and `KYB_ALERT_FROM` are all set; otherwise
nothing happens. The email is sent after the visitor's response, so a mail problem never slows
or breaks a sign-up. A failure appears in the API log as `alert failed: <ErrorName>`, with no
password or address. After changing `.env.api`, restart: `docker compose --env-file .env.web up -d api`.
Check it by joining the waitlist with your own address, then delete that entry with
`main.py waitlist delete`.

## 6. Verify

Run these on the server, then from your own computer:

```bash
# Every service is running; api and web report "healthy"
docker compose --env-file .env.web ps

# The API is up and the sanctions list is loaded (available: true, published_on: ...)
docker compose --env-file .env.web exec api python -c \
  "import urllib.request; print(urllib.request.urlopen('http://127.0.0.1:8000/health').read().decode())"

# Only ports 22, 80 and 443 listen on the public address
sudo ss -tlnp
```

From your computer (replace the domain):

```bash
curl -sI https://gelvo.co.uk/            # HTTP/2 200 and a valid certificate
curl -s  https://gelvo.co.uk/health      # JSON with "status": "ok"
curl -s -o /dev/null -w '%{http_code}\n' "https://gelvo.co.uk/v1/search?q=test"   # 401: the key is required
curl -m 5 http://YOUR.SERVER.IP:8000/health || echo "port 8000 is closed, as intended"
curl -sI http://gelvo.co.uk/            # redirects to https://
```

The access log is off: after a few requests, `docker compose --env-file .env.web logs --tail 20 caddy`
should show no request lines. Only errors and start-up messages appear there.

## 7. Updating

```bash
cd ~/KYB && ./deploy/update.sh
```

The script pulls `main` (fast-forward only), rebuilds the images, restarts the stack and waits
for the API to report healthy. Data folders and certificates are not touched.

Never run `docker compose down -v` on the server: it deletes the Caddy certificate volumes.
Plain `down` and `up` are safe.

### One-command deploy

On your **Mac only**, after committing and pushing:

```bash
./deploy/deploy-remote.sh
```

It refuses to run unless you are on `main`, tracked files have no uncommitted changes and `main`
matches `origin`. It then runs `./deploy/update.sh` on the server over SSH, checks that
`https://gelvo.co.uk/` returns 200 and `/health` is ok, and prints `PASSED` or `FAILED` (with the
command that shows the Caddy and API logs).

Never run `update.sh` on the Mac itself: it is for the server.

| Variable | Default |
| --- | --- |
| `KYB_SSH_KEY` | `~/.ssh/kyb-london.pem` |
| `KYB_SSH_HOST` | `ubuntu@51.24.112.14` |
| `KYB_REMOTE_DIR` | `~/KYB` (on the server; quote it if you set it) |

## 8. Routine jobs (cron)

`deploy/crontab.example` lists the three jobs. Install them into root's crontab, with
`sudo crontab -e`, so the backup can read the data folders.

| Job | When | What |
|---|---|---|
| `cleanup.sh` | 03:10 daily | `main.py cleanup` (deletes data past `data/retention.json`), then removes unused images and build cache older than 7 days |
| `backup-sqlite.sh` | 03:30 daily | Consistent copy of `.data/*.sqlite3` into `backups/`, with an integrity check. Keeps the newest 14 (`BACKUP_KEEP`). |
| `update-sanctions.sh` | Monday 04:00 | Refreshes the sanctions list and restarts the API |

### Restoring a backup

```bash
sudo docker compose --env-file .env.web stop api web   # run from ~/KYB
sudo tar -xzf backups/kyb-YYYYmmdd-HHMMSS.tar.gz -C .data      # overwrites the databases
sudo chown -R 10001:10001 .data
docker compose --env-file .env.web up -d api web
```

Keep a copy of `.env.api` and `.env.web` somewhere else. The backups do not contain them.

## Troubleshooting

- **`api` keeps restarting:** `docker compose --env-file .env.web logs --tail 50 api`.
  The usual cause is an empty `COMPANIES_HOUSE_API_KEY` in `.env.api` (production refuses to start without it).
- **`web` restarts:** it refuses to start if `KYB_API_URL`, `KYB_API_KEY` or `KYB_SITE_URL` is
  empty in production. Check `.env.web`, then `up -d web`.
- **No certificate:** the DNS name must point at this server, and ports 80 and 443 must be
  open to the internet. `docker compose logs caddy` shows the ACME error.
- **Build killed or very slow:** check `free -h` and `swapon --show`. The 2 GB swap from
  `setup-server.sh` must be active.
- **Container logs:** follow them with `docker compose --env-file .env.web logs -f api`.
  The containers write to journald, which keeps them for 30 days (`journalctl -u docker` shows
  the Docker daemon's own messages).
