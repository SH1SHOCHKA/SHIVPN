# SHIVPN Telegram Mini App

## Run locally

From the repository root:

```bash
npm install
cp apps/miniapp/.env.example apps/miniapp/.env
npm run dev:miniapp
```

Set `VITE_API_URL` to the reachable API origin and `VITE_TELEGRAM_BOT_USERNAME` to the bot username without the `@`. Configure the support, offer, and privacy URLs as needed.

Production build:

```bash
npm run build:miniapp
npm run preview:miniapp
```

The Mini App requires Telegram's signed `WebApp.initData` for authentication. Opening the Vite page directly in an ordinary browser shows the Telegram launch prompt; it does not create a fake user or bypass authentication.

## SDKHub components

The UI uses the component source archives supplied in `test/*.zip`. The extraction script merges their `tma/` directories into `src/sdkhub/`. Do not replace these with another UI kit or invent component APIs. To refresh the source files after changing the archives, run:

```bash
bash scripts/extract-sdkhub-components.sh
```

The app composes the SDKHub `TmaScope`, `TabBar`, `RegularButton`, `TextField`, `SegmentedControl`, `SectionList`, `Cell`, and `Text` components. Custom SCSS is limited to SHIVPN branding and page layout.

## Implemented screens and flows

- Home, Tariffs, Friends, Subscription, and Settings tabs.
- BASIC, DUO, and FAMILY tariff cards with 1/3/6/12-month pricing.
- Promo-code validation and Telegram Stars invoice creation.
- One-time three-day trial activation.
- Referral link, share action, QR code, referral-code entry, and camera QR scanning.
- Family invite creation, invite QR/deep link, code entry, and QR scanning.
- Active subscription details, subscription URL copy, and subscription QR.
- Telegram profile details, theme selection, and Russian/English language selection.

Telegram Mini App digital-service checkout is Stars-only. The UI intentionally does not expose SBP or cryptocurrency checkout inside Telegram.

## Start parameters

- `ref_<code>` — applies a referral code after Telegram authentication.
- `family_<code>` — joins an available seat in a family subscription after Telegram authentication.

The camera is requested only after the user taps the QR scan control.

## Current integration gaps

- Set real support, offer, and privacy URLs before launch.
- Email binding/verification is not implemented yet; the app currently includes a basic FAQ and connection guide.
- Device-count enforcement is not implemented by the UI; the backend needs a device registration/binding layer.
- Real payment and Marzban provisioning must be tested end-to-end in a controlled environment before any public launch.
- Have an adult/legal operator review the service, terms, privacy, and payment-account requirements before accepting real payments.
