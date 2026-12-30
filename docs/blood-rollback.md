# Blood rewrite: Fly staging, cutover, and Bun rollback

This document covers only Fly app `starmaster` in `iad`. Do not change Coolify, DNS, or `main`.

## Preserved Bun fallback

| Item | Value |
| --- | --- |
| Git checkpoint | annotated tag `starmaster-bun-94846bfc` at `94846bfc71a56d86f7ca48ab1169f242c77a77eb` |
| Fly release | `v100` |
| Machine | `8655172f642ed8` |
| Image | `registry.fly.io/starmaster@sha256:093b5eea14eaee69088339d099c76288dbf815a567f717750b7f244828b71146` |
| Volume | `vol_rkg9q7y6l7e5n2k4` (`data`, 2 GB, `/data`) |
| Volume snapshot before cutover | `vs_kAe22N09qyGFK8kgDgma` |
| SQLite backup on the Bun volume | `/data/starmaster-pre-blood.db` |

Never mount `vol_rkg9q7y6l7e5n2k4` into a Blood Machine. Blood uses a fresh `blood_data` volume. Accounts, carts, and orders are not migrated.

## Current Blood deployment

| Item | Value |
| --- | --- |
| Machine | `8ed5d6eb3517e8` (`starmaster-blood`) |
| Image | `registry.fly.io/starmaster@sha256:93f2001bfe6f8ec89e785f78311016a6a94f40c4ada0d7faa6a60ec2e5526268` |
| Volume | `vol_49qk57yx57jxx16v` (`blood_data`, 2 GB, `/data`) |
| Public checks | `/healthz` and `/healthz/ready` |

The Bun Machine stays stopped, with its original image and volume, and with public services removed.

## Stage without taking traffic

1. Snapshot the Bun volume and verify a SQLite backup that includes WAL.
2. Build the `blood-lang` image. Do not replace Machine `8655172f642ed8`.
3. Create volume `blood_data` in `iad`.
4. Start a second Machine from the Blood image with **no public services**, mount `blood_data` at `/data`, and keep `AUTO_SEED=false`.
5. Seed that Machine once (`/app/starmaster seed`), reuse the existing image CDN without overwriting objects, then check `/healthz`, `/healthz/ready`, search, login, cart, analytics, and SSE over private access.
6. Restart the Blood Machine and confirm the catalog and a test write survive.

If any check fails, destroy only the Blood Machine and `blood_data`. Leave the Bun Machine running.

## Cut over `starmaster.fly.dev`

Keep one SQLite writer. Do not balance Bun and Blood together.

1. Drain and stop public traffic on Machine `8655172f642ed8`. Disable autostart. Leave the Machine and volume intact.
2. Enable the Blood Machine public service and checks (`/healthz` and `/healthz/ready`).
3. Verify HTTPS, health, login, search, cart, analytics, and SSE through Fly Proxy.

Avoid `fly deploy` against the app while the Bun Machine is the rollback target; an app-wide deploy can replace the fallback.

## Rollback

1. Remove public services from Blood Machine `8ed5d6eb3517e8` and stop it if needed.
2. Restore Machine `8655172f642ed8` services: internal port 3000, HTTP on 80 with HTTPS redirect, TLS on 443, check `GET /healthz`, autostart on. Keep image `sha256:093b5eea14eaee69088339d099c76288dbf815a567f717750b7f244828b71146` and volume `vol_rkg9q7y6l7e5n2k4`.
3. Start `8655172f642ed8` and confirm `https://starmaster.fly.dev/healthz` and catalog pages.

Do not run `fly deploy` for this rollback. Target the two Machines directly so the unused image cannot replace the fallback.

Blood-only writes will not appear after rollback. Bun accounts and orders will not appear in Blood.
