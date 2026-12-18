# Standalone Neon guest check-in

This is the separate public React app for searching the Neon guest roster and confirming arrivals. It does not depend on the NestJS backend or the local PostgreSQL database.

## Public access

There is no PIN or login. Anyone with the page URL can view the guest names, see both M/F statistics, and check guests in. The page can filter by gender and check-in status.

The React app never connects to Neon directly. Its Vercel API functions use the server-only `NEON_DATABASE_URL`; never prefix it with `VITE_`.

## Neon setup

1. In Neon, run the schema at [`../frontend/neon/schema.sql`](../frontend/neon/schema.sql).
2. Set `NEON_DATABASE_URL` in the Vercel project's Production environment.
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
4. Add `NEON_DATABASE_URL` under the project's Production environment variables and deploy.
5. Open `/api/health` on the deployed domain. It should return `{"status":"ok","neonConfigured":true}`. This checks the function runtime and required configuration without querying guest data. If it returns 404, confirm the Vercel project uses `guest` as its Root Directory and that this domain is assigned to that project.
6. If you change Vercel environment variables, redeploy so the new deployment receives them.
7. Open the domain root to search and check in guests.

If `/api/health` reports `neonConfigured` as false, add the missing Vercel environment variable and redeploy. If health itself returns a Vercel function error, the issue is the Vercel function deployment/runtime.

## Local frontend

From this directory, put `NEON_DATABASE_URL` in the ignored `.env` file and run `npm ci` followed by `npm run dev`. The Vite dev server loads it on the server side and uses the same guest API handlers as Vercel; it does not expose the connection string to the browser.
