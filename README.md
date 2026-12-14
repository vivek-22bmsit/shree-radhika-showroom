# Shree Radhika Jewellery Showroom

A full-stack jewellery showroom website with a customer catalogue, product
pricing, appointment bookings, wishlists, an admin workspace, AI chat, and
email broadcasts. The application is a single Node.js/Express service that
serves both its API and the static frontend.

## Technology

- **Node.js 20–22 and Express 5** — HTTP server, API routes, and static files.
- **SQLite (`better-sqlite3`)** — local development and self-hosted database.
- **Turso (`@libsql/client`)** — remote SQL database when `DATABASE_URL` is set.
- **Cloudinary** — persistent product and customer design uploads when all
  Cloudinary credentials are configured.
- **Vanilla JavaScript, HTML, and CSS** — customer showroom and admin dashboard.
- **Gemini (`@google/genai`)** — AI concierge with live product, rate, and shop
  detail function calls.
- **Nodemailer** — optional SMTP email broadcasts with attachments.
- **QRCode** — high-resolution QR images for the printable showroom standee.

## Project structure

```text
ShowRoom/
├── database/
│   ├── init.js                 # Selects Turso or local SQLite and exposes DB methods
│   ├── sqlite.js               # Local SQLite schema and seed data
│   └── turso.js                # Turso schema, seed data, and remote DB adapter
├── public/
│   ├── index.html              # Customer sign-in and registration
│   ├── auth.js                 # Authentication frontend
│   ├── customer-dashboard.html # Customer showroom page
│   ├── customer-app.js         # Catalogue, pricing, bookings, and wishlist UI
│   ├── admin-dashboard.html    # Admin workspace
│   ├── admin-app.js            # Product, booking, customer, and settings UI
│   ├── qr-standee.html         # Printable A5 showroom QR standee
│   ├── js/
│   │   ├── chatbot.js          # Gemini chat widget
│   │   └── security-utils.js   # HTML escaping and safe image URL helper
│   └── styles.css              # Shared showroom styling
├── uploads/                    # Local upload fallback (not persistent on Render)
├── server.js                   # Express app, API routes, auth, uploads, AI, email
├── package.json                # Scripts, dependencies, and supported Node versions
├── package-lock.json           # Locked dependency tree
├── .env.example                # Environment variable template; safe to commit
└── .gitignore                  # Excludes secrets, local databases, uploads, and dependencies
```

## Main capabilities

- Customer registration and login with JWT authentication.
- A 35-category jewellery catalogue with current-rate pricing, filters, stock
  status, and product detail views.
- In-stock visits, made-to-order bookings, custom design notes and optional
  customer design image uploads.
- Customer wishlists and booking status tracking.
- Admin tools for product slots, stock, bookings, customer records, showroom
  details, and metal rates.
- Optional GoldAPI market reference rates. The admin reviews and publishes
  adjusted rates; fetching market rates does not update the shop's published
  prices automatically.
- Gemini concierge function calling for products, metal rates, and showroom
  details.
- SMTP email broadcasts with file attachments.
- Printable high-resolution showroom QR standee. The QR points to the current
  site origin and the showroom name is loaded from the API.
- `/api/health` for service and database health monitoring.

## Run locally

1. Install Node.js 20, 21, or 22.
2. Install dependencies:

   ```sh
   npm install
   ```

3. Copy `.env.example` to `.env`, then set at least:
   - `JWT_SECRET` to a random value of 32 or more characters.
   - `ADMIN_EMAIL` and `ADMIN_PASSWORD`.
4. Start the server:

   ```sh
   npm start
   ```

5. Open `http://localhost:3000`.

If `DATABASE_URL` is empty, the app uses `DB_PATH` (defaults to
`database/showroom.db`). If `DATABASE_URL` is set, the app requires
`DATABASE_AUTH_TOKEN` (or `TURSO_AUTH_TOKEN`) and routes application database
queries through Turso.

If all three Cloudinary variables are set, uploads go to Cloudinary and their
HTTPS `secure_url` is saved in the database. If they are unset, uploads use the
local `UPLOAD_DIR`. Configure all three together; partial Cloudinary
configuration prevents startup.

## Render deployment

Create a **Web Service** from the GitHub repository:

- **Runtime:** Node
- **Build command:** `npm install`
- **Start command:** `npm start`
- **Node version:** the `package.json` engine range (`>=20.0.0 <23.0.0`)

Set the following in Render's environment settings. Do not commit `.env`.

| Variable                                                        | Purpose                                                       |
| --------------------------------------------------------------- | ------------------------------------------------------------- |
| `NODE_ENV`                                                      | Set to `production`.                                          |
| `JWT_SECRET`                                                    | Random secret of at least 32 characters.                      |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD`                                 | Initial admin login; required in production.                  |
| `ALLOWED_ORIGIN`                                                | Comma-separated public website origins, including `https://`. |
| `DATABASE_URL`                                                  | Turso database URL. Recommended for Render deployments.       |
| `DATABASE_AUTH_TOKEN`                                           | Turso access token; use Render secret storage.                |
| `CLOUDINARY_CLOUD_NAME`                                         | Cloudinary cloud name.                                        |
| `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`                   | Cloudinary upload credentials.                                |
| `GEMINI_API_KEY`                                                | Optional Gemini assistant key.                                |
| `GEMINI_MODEL`                                                  | Optional model override; defaults to `gemini-3.5-flash-lite`. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | Optional                                                      |
| email provider settings.                                        |
| `GOLD_API_KEY`                                                  | Optional GoldAPI market reference key.                        |

Render supplies `PORT`; the server binds to `0.0.0.0`. The health check is
`GET /api/health` and returns `200` with
`{"status":"ok","database":"connected"}` when the configured database is
reachable.

Render's local filesystem is ephemeral unless a persistent disk is configured.
For durable products and bookings, use Turso. For durable uploaded images, use
Cloudinary. If you are moving an existing local showroom database, migrate its
records to Turso before switching production traffic; a new Turso database is
initialized with the showroom schema and seed catalogue but does not import a
local `showroom.db`.

For an existing database whose admin credentials need to be synchronized from
the environment, set `RESET_ADMIN_ON_START=true` for a controlled startup,
then set it back to `false`. Leaving it enabled makes the environment values
the admin credentials on every restart.

## Useful routes

| Route                       | Purpose                                 |
| --------------------------- | --------------------------------------- |
| `/`                         | Customer sign-in and registration       |
| `/customer-dashboard.html`  | Customer showroom                       |
| `/admin-dashboard.html`     | Admin dashboard                         |
| `/qr-standee.html`          | Printable A5 QR standee                 |
| `/api/health`               | Render and uptime health check          |
| `/api/settings/live-info`   | Public showroom name for the standee    |
| `/api/qr-code?url=<origin>` | Validated high-resolution QR image data |

## Before pushing or deploying

- Keep `.env`, database files, and uploaded files out of Git.
- Rotate any credentials that have been shared or exposed, then update the
  matching Render environment variables.
- Confirm Render's `ALLOWED_ORIGIN` exactly matches the deployed site origin.
- Confirm the Turso token and all three Cloudinary values are set if using
  cloud storage.
- Verify `/api/health`, customer login, admin login, product uploads, customer
  custom uploads, and the QR standee after deployment.
