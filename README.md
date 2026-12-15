# Ramyeonbar 99 QR Table Ordering System

A QR-based table ordering system with dynamic accessibility modes and
Apriori-based recommendations. BS Information Technology capstone project,
built for Ramyeonbar 99, a 24-hour Korean street food and cafe in Matina,
Davao City.

See the [implementation and API guide](docs/ordering.md), [Appendix A traceability matrix](docs/appendix-a.md)
and [screenshots](docs/ordering-screens/README.md). These describe the current flow.
The older project notes in `tasks/` describe earlier iterations.

## Requirements

- PostgreSQL 15 or later
- Python 3.12 or 3.13
- Node.js 22.12 or later

## Local setup on Windows

For a **new local database**, run these statements once as a PostgreSQL administrator.
Use a unique local password.

```sql
CREATE USER ramyeonbar99_app WITH PASSWORD '<your-password>';
CREATE DATABASE ramyeonbar99_ordering OWNER ramyeonbar99_app;
```

In PowerShell at the repository root, create the environment file only if needed.
Set `DATABASE_URL` to the asyncpg URL with the database credentials and set `SECRET_KEY` to the generated value.

```powershell
if (!(Test-Path .env)) { Copy-Item .env.example .env }
python -c "import secrets; print(secrets.token_urlsafe(48))"
```

## Backend

For an **existing installation**, back up the database and confirm the connection before upgrading.
Stop the API during migration. Keep existing order records, credentials and table tokens.
Skip the virtual environment creation if one already exists.

```powershell
Set-Location backend
python -m venv .venv
.\.venv\Scripts\python -m pip install -r requirements.txt
.\.venv\Scripts\python -m alembic upgrade head
# Empty local database only. Prints development accounts and table paths.
.\.venv\Scripts\python -m seeds.run
.\.venv\Scripts\python -m uvicorn app.main:app --reload --port 8001
```

Existing seeded databases only need the migration and server commands.
Revision `0012_diner_assistance` is forward-only. [Review the data changes and legacy fixture check](docs/ordering.md#database-upgrade)
before applying it. The catalog in `backend/seeds/menu.py` contains 45 dishes.
New development installations start with an empty sales history.

## Frontend

In a second PowerShell window at the repository root, run

```powershell
Set-Location frontend
npm.cmd ci
npm.cmd run dev
```

Open [the local app](http://localhost:5173) with a table path printed by the seed command.
For an existing installation, use the current table QR from Tables & QR.
Open [API documentation](http://127.0.0.1:8001/docs) for request and response schemas.

### Customer ordering

The table code starts or resumes a visit. Choose Standard Menu or Bigger Text & Simpler Menu.
Display controls and language belong to the phone. Review shows the diners, their items, priority and payment.
The final confirmation submits the order. Cashiers check required physical IDs and confirm payment.
A verified Senior Citizen or PWD discount affects only eligible items. Pregnant patrons get queue priority.
After three priority skips a waiting standard ticket is protected.

For pairing demos and test instructions see [recommendations and QA](docs/ordering.md#recommendations).
Demo rankings are opt-in. No synthetic sale is created.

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
docs/        Implementation, tests, Appendix A mapping and screenshots
tasks/       Historical specifications
```
