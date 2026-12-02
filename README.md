# SHIVPN

Telegram Mini App and subscription backend for SHIVPN.

## Project status

The repository now contains the API foundation and a working Telegram Mini App frontend. The frontend is built with the actual SDKHub component sources supplied in `test/*.zip`; the archives are extracted into `apps/miniapp/src/sdkhub` by `scripts/extract-sdkhub-components.sh`. CI runs the TypeScript checks and the Mini App production build.

## Planned architecture

- `apps/api` — TypeScript API, Telegram Web App authentication, Telegram Stars invoices/webhooks, subscriptions, trials, referrals, promo codes, family seats, and Marzban adapter.
- `apps/miniapp` — React/Vite Telegram Mini App frontend, composed from the supplied SDKHub components.
- PostgreSQL + Prisma — persistent users, payments, subscriptions, referrals, promo redemptions, and family membership.
- Marzban — provisions VPN accounts and returns subscription URLs.

## Payment compliance

A VPN subscription is a digital service. Purchases made inside Telegram bots or Mini Apps must use Telegram Stars (currency `XTR`). The in-Telegram checkout will therefore be Stars-only. SBP and cryptocurrency checkout are not exposed inside the Mini App. Any possible external checkout must be reviewed separately and must not be used to circumvent Telegram's digital-goods rules.

Official reference: https://core.telegram.org/bots/payments-stars

## Requirements

- Node.js 22+
- PostgreSQL 16+
- Telegram bot token
- Marzban API URL and admin credentials
- HTTPS public URL for the Mini App and Telegram webhook

## Development

1. Copy `.env.example` to `.env` and fill in the required values.
2. Start PostgreSQL and the API: `docker compose up -d --build`.
3. Check API health: `http://YOUR_SERVER:8080/health`.

For local development without Docker:
1. Install dependencies: `npm install`
2. Generate Prisma Client: `npm run db:generate`
3. Apply the development schema: `npm run db:push`
4. Start API in watch mode: `npm run dev`
5. Copy `apps/miniapp/.env.example` to `apps/miniapp/.env`, set the API URL and Telegram bot username, then run `npm run dev:miniapp`.
6. Create a production frontend build with `npm run build:miniapp`.

The Compose setup runs `prisma db push` at API startup for initial development. For production, replace this with reviewed Prisma migrations before applying schema changes.

Never commit `.env`, bot tokens, Marzban credentials, payment secrets, or production subscription URLs.

## Product rules to implement

- Basic: 1 seat, 3 devices, 50 GB daily traffic.
- Duo: 2 seats, 3 devices per seat, 50 GB daily traffic per seat.
- Family: 5 seats, 6 devices per seat, 50 GB daily traffic per seat.
- Trial: 3 days, once per Telegram account.
- Referral: referred user receives 7 days after a qualifying paid purchase; inviter receives 15/45/60/60 days for 1/3/6/12-month purchases.
- Family invite: a code grants one available seat on an active Duo or Family subscription. It does not create a separately paid subscription.

Device-count enforcement needs a separate device-registration/binding layer; it must not be presented as enforced merely because a plan contains a device limit. Marzban's user API handles user provisioning, expiry, traffic limits, and subscription links; exact daily-reset and inbound configuration must be verified against the installed Marzban version before production use.

## Implemented API foundation

- Telegram Web App `initData` signature and age validation.
- JWT session after Telegram authentication.
- Plan catalog and RUB price calculations.
- Telegram Stars invoice-link creation (`XTR`) and webhook verification.
- Marzban account provisioning, daily traffic reset, and subscription URL storage.
- One-time 3-day trial.
- Referral code application and referral reward accounting.
- Family invite creation and family membership provisioning.
- Promo-code validation and checkout discount calculation.
- Basic `/start` and `/paysupport` bot commands.
- Admin endpoints for promo creation and retrying a paid order whose VPN provisioning failed.

## API routes

- `POST /api/auth/telegram`
- `GET /api/me`
- `GET /api/plans`
- `POST /api/trial/activate`
- `POST /api/payments/stars/invoice`, `GET /api/payments/:paymentId`
- `POST /api/telegram/webhook`
- `GET /api/referrals/me`, `POST /api/referrals/apply`
- `GET /api/family`, `POST /api/family/invite`, `POST /api/family/join`, `DELETE /api/family/members/:memberId`
- `POST /api/promo/validate`
- Admin: `POST /api/admin/promos`, `GET /api/admin/payments`, `POST /api/admin/payments/:paymentId/retry-provision`

## Telegram setup

Configure the bot webhook to `https://YOUR_API_HOST/api/telegram/webhook` and set the same random secret in Telegram's `secret_token` field and `TELEGRAM_WEBHOOK_SECRET`. Configure the Mini App URL in BotFather and set `MINI_APP_URL`. Set `TELEGRAM_BOT_USERNAME`, `SUPPORT_USERNAME`, and the numeric owner/admin Telegram IDs in `ADMIN_TELEGRAM_IDS`.

## Current limitations and production checklist

This is an actively developed foundation, not a production-ready billing service. Before real users or payments:
- Run Prisma validation and migrations against a clean PostgreSQL database.
- Add integration tests for webhook replay, concurrent family joins, promo redemption limits, and payment recovery.
- Add reliable background jobs/outbox processing so successful payments cannot remain paid-but-unprovisioned without an alert/retry.
- Add Telegram Stars refund handling and operational support workflows.
- Implement device registration/enforcement. The current `devicesPerSeat` value is stored for the plan, but Marzban user provisioning alone does not enforce a device-count limit.
- Configure and test the exact Marzban inbound/proxy JSON for the installed server version.
- Configure the Mini App's HTTPS URL in BotFather and set the matching `VITE_API_URL`, `VITE_TELEGRAM_BOT_USERNAME`, support, offer, and privacy URLs in the Mini App environment.
- Add email verification/binding and expand the basic in-app FAQ/connection guide into a full knowledge base.
- Add browser/device registration and enforce each plan's device cap; the current UI displays the included device allowance but does not enforce it.
- Have an adult/legal operator review the service's terms, privacy policy, payment accounts, and applicable requirements before launch.
