# Self-hosting DealDesk

DealDesk is a Node 22 process. It serves the built web app, the API, the public listing pages, and the legal pages from one port.

## What you need

- Node 22 or a container runtime
- Postgres 16, or the embedded database for a single machine you control
- A public HTTPS URL if other people will open share links

`npm start` runs the production server. It binds `PORT` (default `5180`) on every interface unless `HOST` is set (default `0.0.0.0`, which also accepts IPv6). When `DATABASE_URL` is set, DealDesk uses that Postgres database. When it is unset, DealDesk uses the embedded database in `data/pglite` (or `HUNT_PG_DIR`) and prints a warning in production, because an ephemeral disk will drop accounts. If that directory cannot be created, the process keeps serving with an in-memory database. Sample hunts work in either mode. Grok Bot Apps inject `DATABASE_URL` when `cursor-app.json` declares Postgres. Health checks are `GET /health` and `GET /api/health`.

## Environment

| Name | Purpose |
| --- | --- |
| `DATABASE_URL` | Postgres connection string. When set, DealDesk uses it. When unset, DealDesk uses the embedded files. |
| `DATABASE_SSL` | Set to `disable` for a database on a private network without TLS. |
| `DATABASE_SSL_REJECT_UNAUTHORIZED` | Set to `0` only if the provider uses a certificate Node does not trust. |
| `PUBLIC_BASE_URL` | Origin written into `listing.json` and share links. No trailing slash. |
| `HOST` | Bind address. Default `0.0.0.0`. |
| `PORT` | Default `5180`. Containers in this repo use `8080`. |
| `TRUST_PROXY` | `1` always trusts `X-Forwarded-For` and `X-Forwarded-Proto`. `0` never trusts them. Unset trusts them only when the direct peer is a private address, which is the usual case behind a platform proxy. |
| `HUNT_LIVE_NHTSA` | `1` queries the public NHTSA API during a VIN check. `0` skips it. |
| `HUNT_SCRYPT_N` | Leave unset. The default is 16384. Tests lower it; production should not. |

There is no session secret to generate. The cookie value is a random token and the database stores its SHA-256.

## Docker Compose

`docker-compose.yml` starts Postgres and the app on http://localhost:8080. The database password in that file is for a local machine. Change it before you expose the host.

```bash
docker compose up --build
```

The image is built from the `Dockerfile`: Node 22, `npm run build`, then a runtime stage with production dependencies, `build/`, `dist/`, and `schema/`.

## Reverse proxy

Terminate TLS at the proxy. Forward to the app and set:

```
TRUST_PROXY=1
PUBLIC_BASE_URL=https://your.domain
```

The app sets the session cookie `Secure` when the trusted proxy says the request is HTTPS. `GET /health` and `GET /api/health` run `SELECT 1`.

## Rate limits

Auth routes allow 10 requests per 15 minutes per client address. Writes allow 120 per minute. Public VIN, value, and inquiry routes allow 60 per minute. The stored key is a hash of the limit name and the address, not the raw address. A proxy must send the real client address in `X-Forwarded-For` or every visitor shares the proxy's bucket. Leave `TRUST_PROXY` unset when the proxy connects from a private address. Set `TRUST_PROXY=1` only when that header is set by your proxy, not by the visitor. Set `TRUST_PROXY=0` to ignore forwarded headers entirely.

## Backups and leaving

`GET /api/export` downloads `hunt-export.json` (`hunt-account-export/v1`). It omits ceilings, floors, private notes, inquiries, and approvals. `listing.json` on a published listing is the public record only. To move the whole database, dump Postgres. Importing an export creates new ids, sets each listing's floor equal to its asking price, and leaves the share page unpublished.

## Adding a state

`shared/states/index.ts` registers close-the-deal modules. Utah is the only one. A module is a checklist function and a bill-of-sale function. Unknown state codes return 404 from `GET /api/checklist` with the list of codes that exist.
