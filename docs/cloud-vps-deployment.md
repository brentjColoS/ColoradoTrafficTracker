# Cloud VPS Deployment

This is the recommended path for hosting Colorado Traffic Tracker online without
using your own computer. It keeps the repo's normal Docker Compose shape: one VPS
runs PostgreSQL/TimescaleDB, `routes-service`, `ingest-service`, and `api-service`;
Caddy terminates HTTPS and proxies public traffic to the dashboard/API.

Current portfolio deployment:

```text
https://coloradotraffictracker.net/dashboard/
```

That deployment uses a Hetzner VPS, GoDaddy DNS, Caddy for automatic HTTPS, and
the same Docker Compose stack used locally.

## Recommendation

Use a single VPS first.

Best value pick: Hetzner Cloud `CX33` in Germany/Finland if that region is fine
for you. It has 4 vCPU, 8 GB RAM, and 80 GB SSD, which gives this stack real
headroom. Hetzner's June 2026 price-adjustment table lists the Germany/Finland
`CX33` at `$9.99/month` after the adjustment, excluding IPv4. The U.S. Hetzner
plans are much more expensive after the adjustment, so DigitalOcean is simpler
if you specifically want a U.S.-hosted VPS.

U.S.-friendly pick: DigitalOcean Basic/Premium Droplet with 8 GB RAM. DigitalOcean
shows 8 GiB memory / 160 GiB storage / 5,000 GiB bandwidth at `$48/month`.

Avoid free PaaS for this app. Render and Railway are nice for smaller web apps,
but this repository needs multiple always-on services plus a database and
continuous ingest. Render's free docs explicitly say free instances are not for
production, and Railway's free plan is limited to 0.5 GB RAM per service after
trial, which is too small for this stack.

References:

- Hetzner price adjustment table: https://docs.hetzner.com/general/infrastructure-and-availability/price-adjustment/
- Hetzner cloud specs page: https://www.hetzner.com/cloud-made-in-germany
- DigitalOcean Droplets: https://www.digitalocean.com/products/droplets
- Render free instance limitations: https://render.com/docs/free
- Railway pricing and limits: https://railway.com/pricing
- Docker Engine on Ubuntu: https://docs.docker.com/engine/install/ubuntu/
- Caddy install docs: https://caddyserver.com/docs/install
- Caddy reverse proxy quick start: https://caddyserver.com/docs/quick-starts/reverse-proxy

## Target Architecture

```text
internet
  |
  v
Caddy :443 / :80
  |
  v
api-service :8080 on 127.0.0.1
  |
  +--> static dashboard
  +--> dashboard/API endpoints
  +--> PostgreSQL/TimescaleDB on Docker network

ingest-service polls TomTom and writes to PostgreSQL.
routes-service serves corridor metadata to ingest-service.
```

Only Caddy is public. Compose binds the application and database ports to
`127.0.0.1` through `.env.cloud`.

## 1. Create The Server

Recommended baseline:

- Ubuntu 24.04 LTS
- 8 GB RAM
- 80 GB or larger SSD
- SSH key login
- Firewall allowing only `22`, `80`, and `443`

Create DNS:

```text
traffic.example.com A <server-ipv4>
```

Wait for DNS to resolve before asking Caddy to issue HTTPS certificates.

For the current public deployment, the GoDaddy `A` record for
`coloradotraffictracker.net` points at the Hetzner server IPv4. The root domain
redirects to `/dashboard/`.

The primary dashboard's display and history behavior are described in
`docs/dashboard-primary-behavior.md`. Shared-production replay is disabled.
`DASHBOARD_TRACESTRACK_API_KEY` is optional; leaving it empty retains USGS imagery.
Keep optional readers outside the production Compose/update invocation; their
manual lifecycle is documented in `docs/dashboard-sidecar-operations.md`.

## 2. Install Dependencies

SSH in:

```bash
ssh root@traffic.example.com
```

Install base tools:

```bash
apt update
apt upgrade -y
apt install -y ca-certificates curl git ufw
```

Install Docker using Docker's official Ubuntu repository:

```bash
install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
chmod a+r /etc/apt/keyrings/docker.asc

tee /etc/apt/sources.list.d/docker.sources >/dev/null <<EOF
Types: deb
URIs: https://download.docker.com/linux/ubuntu
Suites: $(. /etc/os-release && echo "${UBUNTU_CODENAME:-$VERSION_CODENAME}")
Components: stable
Architectures: $(dpkg --print-architecture)
Signed-By: /etc/apt/keyrings/docker.asc
EOF

apt update
apt install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
docker run --rm hello-world
```

Install Caddy using the current official Caddy package instructions:

```bash
apt install -y debian-keyring debian-archive-keyring apt-transport-https
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' \
  | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' \
  | tee /etc/apt/sources.list.d/caddy-stable.list
apt update
apt install -y caddy
```

Enable a simple firewall:

```bash
ufw allow OpenSSH
ufw allow 80/tcp
ufw allow 443/tcp
ufw --force enable
```

## 3. Install The App

```bash
mkdir -p /opt/colorado-traffic-tracker
git clone https://github.com/brentjColoS/ColoradoTrafficTracker.git /opt/colorado-traffic-tracker
cd /opt/colorado-traffic-tracker
cp .env.cloud.example .env.cloud
nano .env.cloud
```

Required edits:

- `TOMTOM_API_KEY`
- `TOMTOM_SECONDARY_API_KEY` and `TOMTOM_SECONDARY_ENABLED` when the optional
  second account is ready; keep it disabled until the provider dashboard
  confirms its allowance reset
- `CDOT_API_KEY`
- `API_SECURITY_KEYS`
- `POSTGRES_PASSWORD`

Keep `HOST_BIND_ADDRESS=127.0.0.1` so only Caddy is public.
Before enabling the CDOT feed publicly, confirm its retention, display, and attribution terms for this deployment.

For private station, pavement and Iowa State history, see the
[corridor weather collector](../operations/road-weather/README.md).
It uses a separate opt-in systemd timer and SQLite archive, not the
production PostgreSQL database or the subscribed plow feed.

Start the Compose stack:

```bash
APP_ENV_FILE=.env.cloud docker compose --env-file .env.cloud up -d --build
APP_ENV_FILE=.env.cloud docker compose --env-file .env.cloud ps
```

Verify locally on the VPS:

```bash
curl http://127.0.0.1:8080/actuator/health
curl http://127.0.0.1:8080/api/traffic/health
curl http://127.0.0.1:8080/dashboard-api/system/provider-status
```

## 4. Configure HTTPS

Copy the example and edit the domain:

```bash
cp deploy/caddy/Caddyfile.example /etc/caddy/Caddyfile
nano /etc/caddy/Caddyfile
caddy validate --config /etc/caddy/Caddyfile
systemctl reload caddy
```

Open:

```text
https://traffic.example.com/dashboard/
```

For the current deployment:

```text
https://coloradotraffictracker.net/dashboard/
```

## 5. Enable Boot Startup

```bash
cp deploy/systemd/colorado-traffic-tracker.service /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now colorado-traffic-tracker.service
systemctl status colorado-traffic-tracker.service
```

### Winter Watch collector

Winter Watch collection is opt-in on the existing ingest service. Both
applications carry the same additive migration for the current snapshot.
The production API serves the usual traffic endpoints. The experimental
reader consumes the snapshot through its existing read-only database role.

For the five-minute pilot, use the values in `.env.cloud.example`. Confirm the
snapshot table and SELECT access for the experimental reader before enabling
its live view. The collector retains the last complete snapshot on failure.
Watch for HTTP 429 and verify that I-25, I-70, and the existing CDOT incident
and sign feeds continue to advance. If collection degrades an existing feed,
disable `CDOT_SNOWPLOWS_ENABLED` in the private ingest environment and recreate
only ingest-service. Keep the additive table and retained traffic data.

#### Optional plow replay history

Leave `CDOT_SNOWPLOWS_HISTORY_ENABLED=false` until a fresh database backup has
passed checksum and disposable restore checks. Apply the additive V31 migration
through the normal main release, not the experimental sidecar. Confirm the
current snapshot still advances. The migration excludes the existing dashboard
readers from the archive even where new tables normally inherit read access.
Check both reader roles with `has_table_privilege` after migration and after
any bulk grants. Keep replay off. Only if public replay is separately approved,
grant its read-only role `SELECT` on `winter_watch_history`.

Set `CDOT_SNOWPLOWS_HISTORY_ENABLED=true` in the private ingest environment
and recreate only ingest-service. This requires the existing collector to
be enabled; it does not schedule extra calls or change the provider budget.

After the next normally scheduled successful poll, compare the latest history
row with the current snapshot:

```sql
select s.completed_at, jsonb_array_length(s.reports) as matches,
       h.reports = s.reports as same_reports,
       h.latest_source_at is not distinct from s.latest_source_at as same_source_time
from winter_watch_snapshot s
left join winter_watch_history h using (completed_at)
where s.failure is null and s.completed_at is not null;
```

Expect both checks to be true. No row means there is no successful current poll;
a null `same_reports` means no matching archive row. Check ingest logs, V31,
table permissions and lock contention. To pause recording and pruning, set
`CDOT_SNOWPLOWS_HISTORY_ENABLED=false` and recreate only ingest-service.
Leave both tables and migration records intact. See
[history coverage](data-history-coverage.md#winter-watch-plow-history) for retention.

## 6. Day-Two Commands

Status:

```bash
cd /opt/colorado-traffic-tracker
APP_ENV_FILE=.env.cloud docker compose --env-file .env.cloud ps
docker stats
```

Logs:

```bash
APP_ENV_FILE=.env.cloud docker compose --env-file .env.cloud logs -f --tail=200
```

Snapshot/repair helpers:

```bash
./scripts/local-recovery-drill.sh status .env.cloud
./scripts/local-recovery-drill.sh snapshot .env.cloud
./scripts/local-recovery-drill.sh repair .env.cloud
```

Update:

```bash
cd /opt/colorado-traffic-tracker
git pull
APP_ENV_FILE=.env.cloud docker compose --env-file .env.cloud up -d --build
```

Force server code and containers to match current `origin/main`:

```bash
cd /opt/colorado-traffic-tracker
git fetch origin main
git checkout main
git reset --hard origin/main
APP_ENV_FILE=.env.cloud docker compose --env-file .env.cloud down
APP_ENV_FILE=.env.cloud docker compose --env-file .env.cloud up -d --build --remove-orphans
```

Install the optional daily auto-update from `main`:

```bash
cd /opt/colorado-traffic-tracker
chmod +x scripts/server-auto-update.sh
cp deploy/systemd/colorado-traffic-tracker-auto-update.service /etc/systemd/system/
cp deploy/systemd/colorado-traffic-tracker-auto-update.timer /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now colorado-traffic-tracker-auto-update.timer
systemctl list-timers colorado-traffic-tracker-auto-update.timer
```

The updater fast-forwards a clean checkout, rebuilds the Compose services, and
waits up to three minutes for API readiness. It then gives the ingest service up
to six minutes to produce new I-25 and I-70 samples and report a fully healthy
operational status, including a current CDOT fetch. It automatically rolls back
when either deployment check fails. Review its most recent run with:

```bash
systemctl status colorado-traffic-tracker-auto-update.service
journalctl -u colorado-traffic-tracker-auto-update.service -n 100 --no-pager
```

This keeps the server aligned with the portfolio branch without requiring a
personal computer to stay online.

Install the lightweight twice-daily health report after completing the
[Healthchecks.io monitoring walkthrough](healthchecks-io-monitoring.md):

```bash
cd /opt/colorado-traffic-tracker
chmod +x scripts/server-health-check.sh scripts/server-health-report.sh
cp deploy/systemd/colorado-traffic-tracker-health-check.service /etc/systemd/system/
cp deploy/systemd/colorado-traffic-tracker-health-check.timer /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now colorado-traffic-tracker-health-check.timer
```

Each run checks both corridor flow timestamps, CDOT fetch freshness, TomTom
state and combined capacity, disk use, and the optional Windows backup receipt.
It posts a detailed heartbeat to Healthchecks.io, but it does not restart
services or call either traffic provider. Review or disable it with:

```bash
systemctl status colorado-traffic-tracker-health-check.service
journalctl -u colorado-traffic-tracker-health-check.service -n 100 --no-pager
systemctl disable --now colorado-traffic-tracker-health-check.timer
```

For weekly validated dumps and permanent Windows off-site copies, follow
[Windows off-site database backups](windows-offsite-backups.md).

Stop:

```bash
systemctl stop colorado-traffic-tracker.service
```

Destroying the server or running `docker compose down -v` deletes data unless
you have a backup.
