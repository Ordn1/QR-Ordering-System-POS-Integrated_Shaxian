# Ramyeonbar 99 QR Table Ordering System

A QR-based table ordering system with dynamic accessibility modes and
Apriori-based recommendations. BS Information Technology capstone project,
built for Ramyeonbar 99, a 24-hour Korean street food and cafe in Matina,
Davao City.

The full system is specified in `tasks/`. The current build stage is governed
by `tasks/Instructions.md`, which overrides the other documents on scope.

## Requirements

- PostgreSQL 15+ running locally (developed against 16.14)
- Python 3.12
- Node 20+

## Setup

The database and role are created once, outside the application:

```sql
CREATE DATABASE ramyeonbar99_ordering;
CREATE USER ramyeonbar99_app WITH PASSWORD '<password>';
GRANT ALL ON DATABASE ramyeonbar99_ordering TO ramyeonbar99_app;
```

Then copy the environment template and fill it in:

```bash
cp .env.example .env
python -c "import secrets; print(secrets.token_urlsafe(48))"   # SECRET_KEY
```

## Backend

```bash
cd backend
source .venv/bin/activate
pip install -r requirements.txt

alembic upgrade head        # build the schema
python -m seeds.run         # populate demo data, prints table QR URLs

uvicorn app.main:app --reload --port 8001
```

For an existing database, run `python -m alembic upgrade head` from `backend/` before serving the updated app. The upgrade adds the merchant payment and recommendation fields while preserving the saved table QR tokens, tickets, and payments.

For an existing installation with the retired 60-dish demo menu, run
`alembic upgrade head` and then `python -m seeds.upgrade_menu` from `backend/`.
This activates the Ramyeonbar 99 catalog and keeps staff accounts, table codes,
and historical receipts. New recommendation rules use orders from the current catalog.

To reset the database between test runs, stop the backend and run:

```bash
python -m seeds.reset            # keeps the table QR codes already printed
python -m seeds.reset --new-qr   # issues new QR tokens; reprint them afterwards
```

It rebuilds the schema from empty, so every test order, session, kitchen queue,
payment, analytics event and audit entry is cleared. Then it reseeds the menu,
tables, staff and order history, and mines the `standard`, `priority` and
`group` Apriori rules. It refuses to run while other connections to the
database are open, and checks the order-history CSV before dropping anything.

### What the seed contains

- **The restaurant's real menu**: 45 dishes in 5 categories (Kimbap,
  Tteokbokki and Snacks, Rice Meals, Boneless Chicken, Sides), with the English
  name and price from the shop's printed menu, plus Korean (Hangul), Filipino
  and Bisaya names and descriptions. Boneless chicken is two items per flavour,
  Regular and Large. The menu prints no item codes, so none are seeded.
  Calories are left blank rather than estimated. Source:
  `backend/seeds/menu.py`.
- **Order history**: if `backend/seeds/transactions.csv` (or
  `backend/transactions.csv`) exists, it is loaded from that file, and every
  dish it names must match a seeded English name. Otherwise the seed generates
  48 orders over the 16 days before you seed, from a fixed random seed.
  Generated orders are not real diners; they exist so the Apriori job has
  baskets to mine.
- **Register codes**: each dish's optional `pos_code`, the key the cashier
  types into the shop register, is seeded empty because the menu prints no
  codes. Admins set it in the menu editor; until then the register slip shows
  the dish name. Customers never see it.
- **Apriori rules mined from that history** by the same job the admin
  dashboard runs (`python -m jobs.apriori`). None are typed in.
- **No analytics events.** The dashboard's recommendation funnel fills only
  from real sessions.
- **Senior and PWD declarations with the ID check already settled.** A
  verified check keeps the discount; a rejected one is charged full VAT.

Reseeding reproduces the same orders, amounts and rules. Only the dates, which
are relative to the day you seed, and the table QR tokens change.

### Senior and PWD discount

Diners select Senior Citizen, PWD or Pregnant from the menu. A cashier visually checks the physical Senior Citizen or PWD ID before collecting payment. Approval recalculates only the eligible diner's items with the existing VAT exemption and discount. Rejection leaves that share payable at full price. The system records the outcome, staff member and time. Pregnancy gives preparation priority. Display controls are available to everyone.

## Frontend

```bash
cd frontend
npm install
npm run dev        # http://localhost:5173
```

The design system is browsable at `/dev/atoms` — every shared atom in every
variant. Switch the menu size, high contrast and bigger buttons from the bar at the top of that page.

### Dwell threshold during a live walkthrough

The dwell signal fires after 45 seconds on one menu item, which is dead air in
front of an audience. Lower it for the walkthrough and say so out loud — the
mechanism is identical, only the constant differs:

```bash
VITE_DWELL_THRESHOLD_SEC=10 npm run dev
```

Unset, it is 45 seconds. Nothing else about confusion detection changes: two
distinct signals are still required, inside the same 120-second window.

### The adaptive menu

There is no separate senior screen. Each phone has its own display settings:
- **Menu size:** Grid, List (four dishes per screen) or Large (name and price
  first, big photo, full-width Add);
- **High contrast**;
- **Bigger buttons.**

Diners change them in three ways:
- by pinching the menu;
- from the **Aa** button in the header;
- by accepting an offer.

A senior or PWD declaration starts the phone on List with bigger buttons;
pregnant changes nothing on screen.

The menu offers help when it sees a diner struggling. Nothing changes until
the diner taps yes:

| What the menu sees | Offer |
|---|---|
| The page zoomed with two fingers | Make the menu bigger |
| Three taps that just miss a button | Make the buttons bigger |
| Confusion again after dismissing suggested dishes | Ask a crew member |

The **Help** tab in the bottom bar collects everything:
- the step-by-step guide;
- text and buttons;
- **asking a crew member**, which shows on the staff queue with
  an "On my way" button;
- the priority declaration;
- adding someone without a phone.

The dish sheet reads a dish aloud when the phone has a voice for the
language. The admin dashboard's "Help offered by the menu" card counts every
offer, answer, crew call and size change.

Poppins is self-hosted in `public/fonts/` rather than loaded from a CDN,
because the system must work with no internet connection. Korean dish names
fall back to the device's Hangul font (Apple SD Gothic Neo, Noto Sans KR or
Malgun Gothic).

## Alpha testing on the shop's Wi-Fi

### Cashier, kitchen and table turnover

A table QR opens the current session and remembers the phone. Checkout issues a ticket before payment. Each itemized share displays its amount and payment status. A companion can give the ticket number at the counter.

- For **Pay via QR Ph (GCash / Maya / Bank)**, scan the printed merchant QR or save the merchant image from the ticket. Copy the exact amount and submit the full wallet reference or its last 4–6 digits. The cashier always verifies the full reference and amount against the merchant record.
- The **POS Register** at `/staff/pos` takes walk-in orders, records tender and sends paid tickets to the kitchen. The **Cashier** screen handles QR orders from diners' phones.
- Place the restaurant's verified merchant QR PNG at `frontend/public/assets/merchant-qrph.png` to enable the image and download. Set `VITE_MERCHANT_QR_PATH` in `frontend/.env.local` before starting or building the frontend to use a different path under `frontend/public/`. Without the file, the ticket directs diners to the printed standee.
- For **Pay at Counter (Cash / Card)**, receive cash or verify approval on the card terminal. Confirm the received amount in the Cashier screen. Manually enter the sale in the restaurant POS and issue its receipt there.
- The final settled share releases the order to the kitchen. Staff mark it preparing, ready for table delivery, then delivered. Every connected diner receives the updates.
- Staff use Tables & QR to turn over the table after the party leaves. Empty idle sessions can expire. Payment and delivery both leave an occupied session open.

### HTTPS on the LAN

Phones only reach the Vite server, which proxies `/api` and `/ws` to the
backend on `127.0.0.1:8001`, so only Vite needs a certificate. Make one with
[mkcert](https://github.com/FiloSottile/mkcert) for the laptop's LAN address:

```bash
mkcert -install
cd frontend
mkdir certs
mkcert -cert-file certs/rb99-lan.pem -key-file certs/rb99-lan-key.pem localhost 127.0.0.1 <LAN-IP>
```

Vite serves HTTPS whenever those two files exist (`frontend/certs/` is
git-ignored). Then set these in `.env`:

```
FRONTEND_BASE_URL=https://localhost:5173
CORS_ORIGINS=https://localhost:5173,https://<LAN-IP>:5173
COOKIE_SECURE=true
```

Each test phone must trust the mkcert root certificate (`mkcert -CAROOT` shows
the folder; install its `rootCA.pem` on the phone), or the browser warns on
every visit. Reserve the laptop's IP on the router so it does not change
between runs, then export the table QR codes again; they follow
`FRONTEND_BASE_URL`, with `localhost` swapped for the LAN IP:

```bash
cd backend
python export_qr_codes.py
```

Ordering, cash settlement and the kitchen queue work on the local network. Wallet payments require connectivity to the wallet and merchant services.

## 3D dish showcase

On the customer screens each dish photo is raised in relief: menu cards tilt
with scroll and drag, the item sheet turns the dish, and the cart is a black
serving tray. High contrast, reduced motion, phones without WebGL2 and phones
that run slowly all keep the flat photos instead. Tick "Served hot" for dishes
that should steam.

**Photos** live in `frontend/public/menu/`, one per dish, named after the
English name in snake_case without its size (`tteokbokki.webp`,
`honey_butter_boneless_chicken.webp` for both Regular and Large): transparent
WebP, 1024 px square. Dishes listed in `NO_PHOTO` in `backend/seeds/menu.py`
show the bowl emblem until a photo is added.

**Depth maps** drive the relief on the menu cards. After adding or replacing a
photo in `frontend/public/menu/`, regenerate them:

```bash
cd backend
pip install -r requirements-assets.txt   # torch + transformers, dev machines only
python -m jobs.depth_maps                # writes frontend/public/menu/depth/
```

## Order progress illustrations

The receipt and status pages show where the order is with one animated
illustration per stage: a receipt printer while it waits for payment, the
stamped ticket on the kitchen rail, a wok over the fire, the service bell, and
the served bowl. They are flat SVG with CSS animation, so they work on every
phone; reduced motion and accessibility mode show them still. `/dev/illustrations`
shows each one, with a button to replay its arrival.

**Order sounds** are off by default; diners turn them on from the speaker
button under the illustration. The phone vibrates when the order is ready
either way.

## Project layout

```
backend/     FastAPI application, Alembic migrations, seed scripts
frontend/    React application
tasks/       The seven specification documents. Documentation only, never imported
```
