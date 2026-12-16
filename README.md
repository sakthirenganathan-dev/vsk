# VKS Catering — Production Website & Admin Platform

**"Delicious Moments, Perfectly Served"** — 1, Pattaiyam Thottam, Nesavalar Colony Road, Ondipudur, Coimbatore - 641016, Tamil Nadu, India.

A mobile-first Node.js + Express 5 + MySQL web application where catering customers browse dishes with quantities, request quotes, explore packages/gallery/reviews/FAQs, and submit event details (persisted to MySQL before redirecting to WhatsApp so the owner shares personalised quotations directly), while the business owner manages everything via a secure `/admin` panel (including optional private payment tracking on bookings).

---

## Tech Stack
- **Backend**: Node.js (LTS), Express 5, EJS templates
- **Database**: MySQL 8 (`mysql2/promise` parameterised queries + transactions, `express-mysql-session`)
- **Frontend**: HTML5, CSS3, Vanilla JavaScript, local Bootstrap 5.3.9 + Bootstrap Icons + Playfair Display & Poppins (`public/vendor/`)
- **Security**: `helmet` (CSP), `csrf-sync`, `express-session` (HTTP-only cookies, 60-min rolling idle timeout), `bcrypt`, `express-rate-limit`, `express-validator`
- **Uploads**: `multer` (memory storage, 2 MB max, magic-byte validation for JPEG/PNG/WebP) + `sharp` (auto-rotate, EXIF strip, max 1200px resize, WebP output with UUID filenames)

---

## Bilingual Support (English & Tamil)
- **URL Structure**: English is served at `/` (default); Tamil is served at `/ta/*` with self-hosted `Noto Sans Tamil` web fonts, canonical/`hreflang` SEO links, and bilingual `sitemap.xml` entries.
- **Static & Catalog Content**:
  - Public UI strings live in `locales/en.json` and `locales/ta.json` and are summarised for native proofreading in `locales/REVIEW-ta.md` (which also lists seeded demo database content needing review).
  - Database tables (`categories`, `menu_items`, `packages`, `gallery_images`, `faqs`) and `settings` (`tagline_ta`, `address_ta`, `hours_ta`) store optional Tamil columns. Leaving any Tamil field blank safely falls back to the English text on `/ta/*`.
  - Customers submitting from `/ta/*` have `enquiries.lang` saved as `ta` (shown as a **TA** badge in `/admin`) and receive a Tamil WhatsApp enquiry message using localized dish/package names, while `enquiry_items.item_name` always records the English dish snapshot so owner reports remain consistent.
- **Adding a 3rd Language**: Add a locale file under `locales/<code>.json` and register it in `src/config/i18n.js`.

---

## Local Development Setup

1. **Install dependencies**:
   ```bash
   npm install
   ```
2. **Create `.env` from `.env.example`**:
   ```bash
   cp .env.example .env
   ```
   Fill in strong values for `DB_PASSWORD`, `SESSION_SECRET` (min 24 chars), `ADMIN_EMAIL`, and `ADMIN_PASSWORD`.
   - For local MySQL 8 without TLS (`caching_sha2_password`), set `DB_ALLOW_PUBLIC_KEY_RETRIEVAL=true` in `.env` (leave `false` in production).
3. **Create the MySQL database & dedicated non-root user**:
   ```sql
   CREATE DATABASE IF NOT EXISTS vks_catering CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
   CREATE USER IF NOT EXISTS 'vks_app'@'localhost' IDENTIFIED BY 'your_strong_db_password';
   CREATE USER IF NOT EXISTS 'vks_app'@'127.0.0.1' IDENTIFIED BY 'your_strong_db_password';
   GRANT ALL PRIVILEGES ON vks_catering.* TO 'vks_app'@'localhost';
   GRANT ALL PRIVILEGES ON vks_catering.* TO 'vks_app'@'127.0.0.1';
   FLUSH PRIVILEGES;
   ```
4. **Create database tables and (optionally in dev) seed sample data**:
   - Create tables only (safe to re-run):
     ```bash
     npm run db:schema
     ```
   - Development sample data + schema + admin (refuses `NODE_ENV=production`, requires typing `YES`):
     ```bash
     npm run db:setup
     ```
     Or seed sample rows alone in development via `npm run db:seed-demo` (`INSERT IGNORE` preserves existing settings and WhatsApp number).
5. **Start the server**:
   ```bash
   npm start
   ```
   Open `http://localhost:3000` (Public site) or `http://localhost:3000/admin` (Admin panel).

---

## First Deploy Workflow (Production)

First deploy: `db:schema`, then create the admin, then enter real content in the admin panel.

```bash
NODE_ENV=production npm run db:schema
NODE_ENV=production npm run db:seed-admin
```
*(Never run `db:setup` or `db:seed-demo` in production — both refuse to execute when `NODE_ENV=production`.)*

---

## Environment Variables Reference

| Variable | Description | Production Default / Recommendation |
|---|---|---|
| `NODE_ENV` | `development` or `production` | `production` (enables `secure` cookies & generic 500 errors) |
| `PORT` | HTTP listening port | `3000` |
| `BASE_URL` | Canonical public HTTPS URL (falls back to `SITE_URL`; required in production) | `https://vkscatering.in` |
| `SITE_URL` | Optional alias used if `BASE_URL` is unset | Same as `BASE_URL` |
| `TRUST_PROXY` | Proxy hops (`0`/`false` for direct, `1` for one Nginx) or comma-separated IP/CIDR list; **`"true"` is rejected** | `1` when behind Nginx |
| `DB_HOST` | MySQL host | `127.0.0.1` |
| `DB_PORT` | MySQL port | `3306` |
| `DB_NAME` | Database name | `vks_catering` |
| `DB_USER` | Dedicated MySQL user (never `root`) | `vks_app` |
| `DB_PASSWORD` | Strong database password | Required |
| `DB_SSL` | Enable TLS to MySQL (`true`/`false`) | `true` for remote DB; `false` on local socket/loopback |
| `DB_SSL_REJECT_UNAUTHORIZED` | Verify DB TLS cert | `true` |
| `DB_ALLOW_PUBLIC_KEY_RETRIEVAL` | Allow RSA key retrieval without TLS (dev only; forced `false` in production) | Forced `false` when `NODE_ENV=production` |
| `SESSION_SECRET` | Express session signing secret | Random 64-char hex string |
| `ADMIN_NAME` | Initial seeded admin display name | `VKS Owner` |
| `ADMIN_EMAIL` | Initial seeded admin email | Required for first boot |
| `ADMIN_PASSWORD` | Initial seeded admin password | Strong password; change on first login |

---

## Clearing Demo Data Before Launch
To remove sample enquiries, enquiry items, bookings, customers, and reviews while preserving admins, categories, menu items, packages, FAQs, gallery, and settings:
```bash
npm run db:clear-demo
```
*(Refuses to run if `NODE_ENV=production`, and requires typing `YES`.)*

---

## Database & Uploads Backup & Restore

### Create Backup
```bash
npm run db:backup
rsync -a uploads/ backups/uploads_$(date +%Y%m%d_%H%M%S)/
```
`npm run db:backup` creates a timestamped `.sql` dump under `backups/` via `mysqldump` without passing the password on the command line. Always copy or `rsync` the `uploads/` directory alongside the SQL dump so menu, package, and gallery WebP files are backed up together with the database.

### Restore Backup
```bash
MYSQL_PWD="your_db_password" mysql -h 127.0.0.1 -u vks_app vks_catering < backups/vks_catering_YYYYMMDD_HHMMSS.sql
rsync -a backups/uploads_YYYYMMDD_HHMMSS/ uploads/
```

---

## VPS Production Deployment (Ubuntu + Node + MySQL + PM2 + Nginx + HTTPS)

1. **Server prerequisites**:
   - Install Node.js LTS, MySQL Server 8, Nginx, Certbot (`python3-certbot-nginx`), and PM2 (`npm i -g pm2`).
2. **Deploy & configure**:
   - Clone repo to `/var/www/vks-catering`, run `npm ci --omit=dev`.
   - Create `.env` with `NODE_ENV=production`, `TRUST_PROXY=1`, `BASE_URL=https://yourdomain.com`, `DB_ALLOW_PUBLIC_KEY_RETRIEVAL=false`, and strong secrets.
   - First deploy: run `npm run db:schema`, then `npm run db:seed-admin`, then log into `/admin` to enter real content.
3. **Start with PM2 & enable log rotation**:
   ```bash
   pm2 install pm2-logrotate
   pm2 set pm2-logrotate:max_size 20M
   pm2 set pm2-logrotate:retain 14
   pm2 start server.js --name vks-catering
   pm2 save
   pm2 startup
   ```
4. **Nginx reverse proxy (`/etc/nginx/sites-available/vks-catering`)**:
   - `client_max_body_size 25M;` allows multi-image gallery uploads (up to 10 × 2 MB images plus form fields).
   - Forwarding `X-Forwarded-For` and `X-Forwarded-Proto` works together with `TRUST_PROXY=1` so `express-session` secure cookies and `express-rate-limit` per-client IP limits work accurately behind Nginx.
   ```nginx
   server {
       listen 80;
       server_name yourdomain.com www.yourdomain.com;

       client_max_body_size 25M;

       location / {
           proxy_pass http://127.0.0.1:3000;
           proxy_http_version 1.1;
           proxy_set_header Host $host;
           proxy_set_header X-Real-IP $remote_addr;
           proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
           proxy_set_header X-Forwarded-Proto $scheme;
       }
   }
   ```
5. **Enable HTTPS**:
   ```bash
   sudo nginx -t && sudo systemctl reload nginx
   sudo certbot --nginx -d yourdomain.com -d www.yourdomain.com
   ```
6. **Verify owner workflow**: Log into `https://yourdomain.com/admin`, go to **Change Password**, and update the initial seeded password.
