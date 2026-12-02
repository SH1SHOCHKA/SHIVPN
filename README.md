# SHIVPN

Telegram Mini App and subscription backend for SHIVPN.

## Project status

This repository is being built in stages. The backend foundation and database model are the first stage. The Mini App UI is intentionally not implemented with a substitute component library: it will be built after the supplied SDKHub Telegram Mini App component reference can be inspected. The SDKHub page was not reachable from the current development environment, so no SDKHub component names or installation commands are being guessed.

## Planned architecture

- `apps/api` — TypeScript API, Telegram Web App authentication, Telegram Stars invoices/webhooks, subscriptions, trials, referrals, promo codes, family seats, and Marzban adapter.
- `apps/miniapp` — Telegram Mini App frontend, using only the components and setup instructions from SDKHub.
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
2. Install dependencies: `npm install`
3. Generate Prisma Client: `npm run db:generate`
4. Apply migrations: `npm run db:push`
5. Start API in watch mode: `npm run dev`

Never commit `.env`, bot tokens, Marzban credentials, payment secrets, or production subscription URLs.

## Product rules to implement

- Basic: 1 seat, 3 devices, 50 GB daily traffic.
- Duo: 2 seats, 3 devices per seat, 50 GB daily traffic per seat.
- Family: 5 seats, 6 devices per seat, 50 GB daily traffic per seat.
- Trial: 3 days, once per Telegram account.
- Referral: referred user receives 7 days after a qualifying paid purchase; inviter receives 15/45/60/60 days for 1/3/6/12-month purchases.
- Family invite: a code grants one available seat on an active Duo or Family subscription. It does not create a separately paid subscription.

Device-count enforcement needs a separate device-registration/binding layer; it must not be presented as enforced merely because a plan contains a device limit. Marzban's user API handles user provisioning, expiry, traffic limits, and subscription links; exact daily-reset and inbound configuration must be verified against the installed Marzban version before production use.

## Current limitations

This initial repository foundation is not production-ready and must not accept real payments until webhook verification, idempotency, Marzban provisioning, refund/support flows, migrations, and end-to-end tests are completed.
