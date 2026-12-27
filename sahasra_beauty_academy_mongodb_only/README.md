# Sahasra Beauty Academy — MongoDB-only storage

This is the existing mobile-responsive Sahasra storefront and admin dashboard, updated to serve the website and its API from **one Node.js hosting service**. MongoDB Atlas stores all database records and uploaded files. No separate S3 bucket, Google Drive, R2, or Cloudinary account is required. The GitHub repository holds code, not database passwords or student files.

## Architecture
GitHub source repository → Node.js web service (website + authenticated API) → MongoDB Atlas `sahasra_beauty`.

GitHub Pages is static hosting, cannot execute the API, and its usage policy does not permit live e-commerce or sensitive login transactions. A Node-compatible host that permits your intended use is still required. The old private site preview is unchanged; no existing preview records have been migrated.

## Upload the update to GitHub without VS Code
1. Extract this ZIP. Keep the original repository private.
2. Upload the contents to the repository root (not a nested folder), replacing matching files.
3. Confirm the root contains `package.json`, `Dockerfile`, `backend/`, and `dist/`. The production launcher is the root package.
4. Do not upload `.env`, passwords, Atlas connection strings, or real certificate files. Commit changes.

## Host the application
A Git-connected Node.js or Docker web-service host is required; no separate frontend hosting is needed. The included Dockerfile uses Node.js 22, installs the workspace dependencies and serves the application on port 3001. With a Node buildpack, use root directory `.`, build command `npm install` and start command `npm start`. Expose HTTP port 3001 through the provider's HTTPS public service. Route health checks to `GET /api/health`.

One candidate for evaluation is Northflank Sandbox: https://northflank.com/pricing/ (check current availability, allowed use and outbound networking before deploying). A free or sandbox hosting instance can have limits; do not assume production uptime or a zero-cost launch. The host must allow outbound TLS connections to MongoDB Atlas and provide an appropriate IP or documented egress range that you can authorize. If that is unavailable, choose a different hosting/networking arrangement; do not expose Atlas to all IPs just to make a connection work.

Set the following variables in the host's **server-side secret/configuration panel**, never in the frontend or GitHub source:

| Name | Value |
|---|---|
| MONGODB_URI | Atlas Node.js connection string, with the database-user password URL-encoded |
| MONGODB_DB | sahasra_beauty |
| PUBLIC_SITE_URL | Final HTTPS website URL provided by the host |
| JWT_SECRET | Strong random secret at least 32 characters (prefer 32 random bytes encoded as hex) |
| ADMIN_EMAIL | Academy administrator's email |
| ADMIN_PASSWORD_HASH | bcrypt hash (preferred) |
| ADMIN_PASSWORD | Optional, instead of ADMIN_PASSWORD_HASH: new strong password, 12–72 UTF-8 bytes, kept only in host's encrypted secret manager |
| PORT | 3001 |
| TRUST_PROXY | Optional: 1 only if host documents a single trusted reverse proxy |

When ADMIN_PASSWORD is used, the backend hashes it at startup, removes it from its process environment, and uses only the hash for authentication. Do not reuse a password previously shared in chat. Use the hash variant when possible; locally `npm run hash-password` accepts a password on stdin, not on the command line. On startup the app creates relevant collections and indexes automatically and seeds default categories if needed. Existing settings are preserved.

In Atlas create a database user with read/write permissions only on `sahasra_beauty` and allow the hosting provider's verified egress IP(s). Never expose the URI in `dist/config.js`. The server sets the browser's API URL automatically. In the hosted application, visit the root URL; test `/api/health` (expect `{"ok":true}`), then open the Admin tab.

## Data and media
- `products`, `categories`, `banners`, `courses`, `students`, `orders`, `settings` contain metadata and business records.
- `files` holds BSON Binary data in bounded documents. Optimized images have a 1 MiB server-side limit; the frontend resizes to fit the product or banner canvas and compresses to WebP before upload. Image URLs are public and cacheable; files are not embedded in the catalog response.
- Certificates accept valid PDFs up to 10 MB in the frontend. The API stamps a QR code on the bottom-right of the first page (reserve space), allows stamped files up to 12 MiB, and links each file to its student's unique ID. All documents stay below MongoDB's 16 MiB BSON document limit. Replacing a certificate removes the previous file after successfully linking the new one.
- The public verification endpoint returns name, course, issue date and validity only. Student roll number plus password is needed to download the PDF. Password hashes, PDF file pointers and physical file bytes are not returned in public metadata. Revoked students cannot download.
- Deleting a product archives its record, rather than physically deleting the image. Old or unused product images and orphaned uploads can still consume storage; periodically review them before cleanup. Do not delete referenced files. Revoked certificates are retained for recordkeeping. Establish a retention policy and backups.
- Atlas Free storage is limited (512 MB including indexes), shared between uploaded files and records. Compress images and PDFs; monitor usage before uploading many files. Large catalogs or many certificates may require additional storage or a paid cluster.

## Local preview and checks (optional)
Open `dist/index.html` using a static server for the sample-only preview (no live data or secure admin login). The sample certificate is not a genuine credential. On the real Node service, the sample certificate download route is disabled and `/config.js` connects to the real API.

For a real local test with Node.js 22+:
1. From project root, `npm install`.
2. Copy `backend/.env.example` to `backend/.env`; configure private settings and set `PUBLIC_SITE_URL=http://localhost:3001`.
3. Run `npm run check-db` and `npm start`, then open http://localhost:3001.
4. Run `npm run check` and `npm test` for source and media helper tests.

## Before real orders or certificates
Test adding/editing/deleting a product with a photo, category management, advertisement, course creation, checkout WhatsApp total/address/phone, valid and invalid admin authentication, student password protection, certificate replacement, cross-student access rejection, QR verification and revocation. Configure business terms, privacy and shipping/returns, monitoring, backups, security review, and abuse protection. Orders are inquiries pending WhatsApp confirmation; no online payment or automatic stock deduction is included. The current implementation loads the catalog at once; server-side pagination will be important for a large inventory. 
The project has syntax checks and four standalone media helper tests. A full API run, Docker build and live Atlas integration need to be verified after installing dependencies and configuring the hosting account and database. No credentials are included.
