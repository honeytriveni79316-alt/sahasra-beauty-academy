# Sahasra Beauty Academy — Supabase edition

The existing storefront, mobile layout, logo, admin dashboard, WhatsApp checkout, courses, certificate upload and QR verification are retained. This edition follows the earlier Shri Threads approach: Supabase provides the database, authentication, file storage and API. No separate Node.js host, Render, Koyeb, MongoDB, Cloudinary, or Google Drive is required.

## 1. Create the project

Open https://supabase.com/dashboard, sign in and choose **New project**. Name it `sahasra-beauty-academy`, choose a nearby available region, and select a free organization/project if available. Store the database password privately; the frontend never needs it. Do not alter another project's tables.

## 2. Create the database

Open SQL Editor → New query. Paste the entire file `supabase/setup.sql` and click Run. It creates:
- `academy_records` for products, categories, advertisements, courses, students, orders and store configuration;
- protected student sessions and database-backed request limits;
- an image bucket `sahasra-images` and a private certificate bucket `sahasra-certificates`;
- row-level security and restricted database helper functions.

Public browser keys have no direct access to private data or table writes. Only the Edge Function uses the server role. Run this script on a new project, not the previous Shri Threads database.

## 3. Register the administrator

In Authentication → Users, add the administrator manually with a **new strong password** and confirm the email if the dashboard offers that option. Copy the user UUID from the Users view. Turn off public user signup in Authentication settings. The UUID, not a user-submitted email or role, determines who may access our admin API.

## 4. Deploy the Edge Function (no VS Code or CLI required)

In the Supabase dashboard open Edge Functions and create a function named `sahasra-api` using the editor. Replace its source with the complete contents of `supabase/functions/sahasra-api/index.ts`. Deploy it. Configure these two secrets in Edge Functions → Secrets (not in your repository):
- `ADMIN_USER_ID`: the administrator's UUID from Step 3.
- `PUBLIC_SITE_URL`: the final HTTPS storefront URL, including the path if any, without a hash.

The default Supabase keys and URL are supplied by Supabase's function environment. Never put a service-role/secret API key into client code or share it. Ensure the function's gateway **Verify JWT** or **Enforce JWT verification** setting is OFF. This is required because the catalog/verification are public and student sessions are short-lived opaque tokens, not Supabase Auth JWTs. The function itself checks a valid Supabase Auth session and administrator UUID on every admin route, and separately validates student session and certificate ownership on every download. Do not disable these checks. The included `supabase/config.toml` specifies the same gateway configuration for deployments using the CLI.

## 5. Connect GitHub and the storefront

Keep the existing repository private. Upload the contents of this ZIP to the root, replacing the matching files and adding the `supabase` directory. The previous MongoDB `backend`, `Dockerfile`, and root Node package are no longer needed; you may delete those old files from the repository after confirming that the new package is uploaded. Never upload credentials.

In `dist/config.js`, replace the two empty strings with the **project URL** and **publishable key** (or legacy anon key) from your Supabase project's Connect/API Keys panel. These are intended for browser use; never paste the secret/service-role key. Commit.

GitHub Pages can show a noncommercial demo, but its hosting rules prohibit live commercial stores and sensitive login transactions. For this live storefront, use Cloudflare Pages connected to GitHub; Supabase remains the only backend and data provider. In Cloudflare Pages, select the existing repository, branch `main`, no framework preset, build command `exit 0`, build output directory `dist`, and repository root as the root directory. After your final pages.dev or custom URL is assigned, set that exact URL in the Edge Function's `PUBLIC_SITE_URL` secret (including any path). Subsequent GitHub commits trigger frontend deployment. The code intentionally shows "Store setup in progress" on a public site before API configuration, rather than a fake admin login.

## 6. Test

Open the final website; the catalog should load. The storefront initially has categories but no real products or courses. Use the Admin link to sign in and create real entries. Verify all of these before accepting real orders:
- Invalid admin credentials denied; valid admin can create, update, archive products and banners, add/rename categories, create courses and add students.
- Upload an image; the mobile frontend fits and compresses to WebP, and the file is served from the public image bucket.
- Cart totals are calculated and validated server-side from catalog prices. WhatsApp orders are inquiries until the owner confirms.
- New student gets unique roll number and password; password is hashed in Postgres. Upload a non-sensitive test PDF (up to 10 MB; use a small PDF to stay within edge CPU limits). A verification QR is stamped in the bottom-right of page one; reserve blank space there. Try downloading with the wrong roll/password, another student's credentials, expired session, and revoked certificate. Confirm private bucket is not publicly accessible. Scan QR on another device to ensure the final website opens and returns only limited certificate metadata.
- Test category deletion, course removal, PDF replacement, CSV import, and mobile behavior. Archived items retain files; remove unused media deliberately after verifying references. Configure policies, backups and retention before real student records or customer details are stored.

## Free plan and current limitations

Supabase Free has a limited database and file storage allowance and can pause inactive projects. Edge Functions have runtime/CPU limits; use compressed PDFs and images. Large volumes may require a plan upgrade. Existing MongoDB database and private ChatGPT preview are not migrated. The new schema is designed for a fresh Supabase project. This package was checked with JavaScript/TypeScript source syntax and six mocked handler smoke tests. It has not been deployed or tested against a live Supabase project yet; SQL, Deno dependencies, auth, storage and QR/PDF stamping require real integration testing.

For a local sample only, serve `dist/` on localhost (not for real student details). Tests can be run with Node 22+ using `node --test tests/edge-smoke.mjs`; no local tools are required for the actual Supabase and GitHub dashboard deployment.
