# Standalone Neon guest check-in

This is the separate public React app for searching the Neon guest roster and confirming arrivals. It does not depend on the NestJS backend or the local PostgreSQL database.

## PIN access

There are two shared PINs: `GUEST_M_PIN` grants access only to male (`M`) guests, and `GUEST_F_PIN` grants access only to female (`F`) guests. Use different 6–12 digit values. The server enforces the gender restriction for guest searches, statistics, and check-ins; it is not just a page filter. After signing in, guards see the total, checked-in, and remaining counts for their permitted gender. The PIN stays in memory while the page is open, so refreshing the page requires signing in again.

The React app never connects to Neon directly. Its Vercel API functions use server-only environment variables; never prefix these with `VITE_`.

## Neon setup

1. In Neon, run the schema at [`../frontend/neon/schema.sql`](../frontend/neon/schema.sql).
2. Set `NEON_DATABASE_URL`, `GUEST_M_PIN`, and `GUEST_F_PIN` in the Vercel project's Production environment. The two PINs must be different and contain 6–12 digits.
3. Whenever the roster changes, download fresh **M list** and **F list** spreadsheets from the local Admin page. Put them in `backend/`, make sure `NEON_DATABASE_URL` is set in `backend/.env`, and run this from `backend/`:

   ```powershell
   node scripts/import-guests-to-neon.mjs .\male-roster.xlsx .\female-roster.xlsx
   ```

   In Git Bash, use `./male-roster.xlsx ./female-roster.xlsx` for the file paths. The importer reads the `Name`, `Gender`, and `Who` columns, inserts new identities, skips duplicates, and does not change remote check-in statuses. Re-running it is safe; existing matching guest rows are skipped, not overwritten.

   To replace the entire guest roster and reset all check-in statuses, add `--replace`:

   ```powershell
   node scripts/import-guests-to-neon.mjs .\male-roster.xlsx .\female-roster.xlsx --replace
   ```

   Replace mode validates that both files contain guests and that their rows have the expected gender, then deletes and imports guest rows in one transaction. Other Neon tables and the schema are preserved. It connects directly to Neon, so the local NestJS server does not need to be running.

## Deploy as a separate Vercel project

1. Import this repository as a new Vercel project.
2. Set **Root Directory** to `guest`.
3. Select the Vite preset, build command `npm run build`, and output directory `dist`.
4. Add `NEON_DATABASE_URL`, `GUEST_M_PIN`, and `GUEST_F_PIN` under the project's Production environment variables and deploy.
5. Open `/api/health` on the deployed domain. It should return `{"status":"ok","neonConfigured":true,"pinsConfigured":true}`. This checks the function runtime and required configuration without querying guest data. If it returns 404, confirm the Vercel project uses `guest` as its Root Directory and that this domain is assigned to that project.
6. If you change Vercel environment variables, redeploy so the new deployment receives them.
7. Open the domain root, enter the M or F PIN, then search and check in guests from that gender's list.

If `/api/health` reports either configuration as false, add the missing Vercel environment variable and redeploy. If health itself returns a Vercel function error, the issue is the Vercel function deployment/runtime.

## Local frontend

From this directory, put `NEON_DATABASE_URL`, `GUEST_M_PIN`, and `GUEST_F_PIN` in the ignored `.env` file and run `npm ci` followed by `npm run dev`. The Vite dev server loads them on the server side and uses the same guest API handlers as Vercel; it does not expose the connection string or PINs to the browser.
