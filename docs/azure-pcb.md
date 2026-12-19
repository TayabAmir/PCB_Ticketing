# PCB on the existing Azure VM

The PCB website, accounts, checkout, admission and admin dashboards use one HTTPS origin. The private Tickets service serves fixtures and availability. Orders serves the authenticated fan’s booking history. PostgreSQL owns reservations, prices at purchase, payments, QR issuance and gate redemption. The deployed payment provider is simulated. Mail delivery is disabled on the hosted prototype.

## Prepare the release

Use a Linux release directory containing this repository, Docker Engine with Compose v2, Python 3, and the existing VM hostname. In that directory:

```sh
python3 infra/init-env.py YOUR-VM-HOSTNAME
dc() { sudo docker compose -f compose.azure.yaml "$@"; }
dc build api tickets web
dc up -d
dc run --rm api python -m app.seed
curl --fail http://127.0.0.1:18080/api/events
```

The initializer creates a private .env once. Preserve it across releases. The existing tessera_caddy-data volume supplies the TLS certificates. Set PCB_CADDY_VOLUME if the previous installation named it differently. The public Caddy service starts only with the public profile. The preview binds to loopback. SSH port forwarding can display it locally before cutover.

Hosted demo accounts use PCB_SEED_PASSWORD in the VM’s .env. Start a fresh fan account from the website. Keep the seed password private because it grants access to staff accounts too. Never enter real payment or identity information. Bulk seeding is idempotent and may take several minutes to reach the Orders service.

## Verify and switch

```sh
dc ps
dc exec -T db psql -U pcb -c 'select kind, count(*) from pcb_outbox group by kind'
dc logs --tail=30 relay
dc exec -T api python -m integration.check_services
dc stop orders
dc exec -T api python -m integration.check_recovery offline
dc up -d --wait orders
dc exec -T api python -m integration.check_recovery online
```

The check creates fake bookings, exercises simultaneous requests for two seats, pays through the mock provider, downloads a PDF and scans a ticket twice. It queries the private services directly to verify delivery. Its fixture is withdrawn afterwards. Run only in a demo environment. To run the existing backend tests use an entirely separate test database as described in the repository README.

Before switching, record the old Compose location, back up its deployment configuration and preserve its volumes. In the old TESSERA directory stop its Caddy service with its original Compose files. In the PCB release directory run:

```sh
dc --profile public up -d caddy
curl --fail "https://YOUR-VM-HOSTNAME/api/site"
curl --fail "https://YOUR-VM-HOSTNAME/api/events"
```

After confirming the PCB homepage and API, stop the original TESSERA Compose project. Keep its volumes for rollback. To restore the original website, stop PCB Caddy, then run the original TESSERA Compose up command. Both deployments use the same certificate storage and only one Caddy should own ports 80 and 443 at a time.

### Existing VM paths

The active PCB release lives at `~/pcb-release-1219`. Its generated environment is `~/pcb-release-1219/.env`. The previous deployment is in `~/tessera`; its pre-cutover backup is in `~/pcb-rollback-1219`. To restore the previous public website:

```sh
cd ~/pcb-release-1219
sudo docker compose -f compose.azure.yaml --profile public stop caddy
cd ~/tessera
sudo docker compose --env-file .env.azure -f compose.yaml -f compose.azure.yaml up -d --no-build
```

## Delivery and recovery

Application transactions enqueue changes using PostgreSQL triggers, including writes from the scheduler and seed scripts. The relay publishes allowlisted snapshots to NATS Streaming. Durable consumers persist them in MongoDB using a monotonically increasing version. PostgreSQL keeps each pending change until the new version is visible. A retry is safe after either a publish timeout or process restart. Recent changes and service outages fall back to SQL. Exact seat maps and booking details always use SQL.

Set PROJECTION_READS=false and recreate api to serve reads directly from PostgreSQL during maintenance. If rebuilding lost Mongo data, start with empty PCB view databases, keep reads disabled, and enqueue the current records:

```sql
INSERT INTO pcb_outbox(kind, entity)
SELECT 'event', id FROM events UNION ALL
SELECT 'day', id FROM event_days UNION ALL
SELECT 'booking', id FROM bookings;
```

Wait for the queue to drain, compare the service results to the API and then enable projected reads. Retain PostgreSQL, Mongo, NATS and Redis volumes on restart. This single-VM configuration is a prototype; its checks cover correctness and recovery, not stadium-scale capacity.
