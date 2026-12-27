# Sahasra Beauty Academy — MongoDB setup

This is the current rebranded website export, including the static frontend, admin dashboard, and Node.js/MongoDB backend template. The existing private hosted site continues using its D1 database; this is a separate production starter, not a migration of existing live records.

## First: verify your Atlas connection (Windows / VS Code)

1. In MongoDB Atlas, select the project and cluster. In Network Access, authorize your current public IP for this local test. Use a dedicated database user restricted to the `sahasra_beauty` database. For production, authorize the backend host's outbound IP(s).
2. Extract this ZIP, open the extracted folder in VS Code and open a terminal.
3. Install Node.js 20+ if necessary.
4. Run:

```powershell
cd backend
npm install
Copy-Item .env.example .env
```

5. Open `backend/.env`, replace the MONGODB_URI with the Atlas Drivers connection string and its actual encoded database-user password. Keep MONGODB_DB=sahasra_beauty. Keep the password and the connection string private; do not commit or send the .env file.
6. Run:

```powershell
npm run check-db
```

Expected result: `MongoDB connection successful!` The connection test only pings Atlas; the application initializes its collections and indexes when the full backend starts.


## Preview
Serve `dist/` using any static server, e.g. `python -m http.server 8080 --directory dist`. Admin: footer → Admin dashboard → Open demo admin. Student: DEMO001 / demo1234. Sample verification ID: demo-cert-a7c9. The published demo certificate is illustrative only.

## Production setup
1. Create a MongoDB Atlas database user with database-only permissions and a network allowlist for your API hosting environment. Store credentials as server secrets only.
2. In `backend/`, use Node 20+ and run `npm install`. Copy `.env.example` to `.env`, set production variables, and set a strong random JWT secret. Generate a bcrypt password hash with `npm run hash-password` (password is read from stdin, not a command argument; finish input with EOF). Use the hash as ADMIN_PASSWORD_HASH.
3. Set Cloudinary server credentials for public product images. Configure a **private** S3-compatible bucket with only the API service's credentials for certificate files. Never make it publicly readable. The API streams PDFs only after student authentication. The PDF upload automatically adds a verification QR to the bottom-right of the first page; reserve blank space there. The QR PNG is also available separately in admin.
4. Deploy the Node API to a Node-compatible host supporting commercial use, with HTTPS, and set PUBLIC_SITE_URL to the final static frontend URL. Set TRUST_PROXY=1 only if the API host uses a single trusted reverse proxy.
5. Edit `dist/config.js` to `window.AUREA_API = "https://YOUR-API-HOST/api";` — never put database credentials or secrets in frontend files.
6. Keep the code in a GitHub repository. Connect it to a commercial-compatible static host (e.g. Cloudflare Pages) and set output directory to `dist`, with no frontend build command. Do not use GitHub Pages for the live commercial shop. Publish frontend and backend with HTTPS.
7. Log into the admin page and configure the WhatsApp business number, categories, actual products, banner promotions, courses and students. Upload certificates only in production, with authorization. Test the QR on a second device using the final public domain.
8. Set up monitoring, backups, retention and privacy/return policies. Review security before real customer or student data is accepted. Production order records start as inquiries, not confirmed orders. No automatic stock deduction or payment processing is included yet. Confirm availability and shipping manually through WhatsApp.
9. For large catalogues, switch the initial full catalog fetch to server-side pagination and indexed search. CSV imports require categories to exist in production. Test a small batch before a large import.

## Data
MongoDB collections: products, categories, banners, courses, students, orders, settings. Public product records have image URLs, not binary photos. Student passwords are bcrypt hashes; a random verification ID is independent of roll number. Public verification returns only name, course, issue date and validity, not PDF links, roll numbers, passwords or personal contact information. The sample PDF is not a genuine credential.

## Current status
The frontend uses plain JavaScript and CSS to keep the preview lightweight and portable. The Node/Express/MongoDB API is included, but needs your actual service accounts, production host, storage bucket and launch testing. The private hosted site uses server-side D1/R2. The MongoDB backend and connection-test script are syntax-checked but still need a successful live Atlas connection, configured secret values, storage, backend hosting and launch testing. Existing hosted records are not included in this export.
