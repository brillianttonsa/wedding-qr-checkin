# Standalone Neon guest check-in

This is the separate public React app for searching the Neon guest roster and confirming arrivals. It does not depend on the NestJS backend or the local PostgreSQL database.

## Public access notice

There is no login or PIN. Anyone with the deployed URL can view guest names, gender, and group/source labels, and can mark arrivals. Do not use this app if guest details or check-in actions must be restricted.

The React app never connects to Neon directly. Its Vercel API functions use the server-only `NEON_DATABASE_URL` variable.

## Neon setup

1. In Neon, run the schema at [`../frontend/neon/schema.sql`](../frontend/neon/schema.sql).
2. Set `NEON_DATABASE_URL` in the Vercel project's Production environment. Do not add a `VITE_` prefix or put the connection string in browser code.
3. If you have not copied the roster yet, download the **M list** and **F list** spreadsheets from the local Admin page. With `NEON_DATABASE_URL` in `backend/.env`, run from `backend/`:

   ```powershell
   node scripts/import-guests-to-neon.mjs .\male-roster.xlsx .\female-roster.xlsx
   ```

   The importer reads the `Name`, `Gender`, and `Who` columns, skips duplicate identities, and does not change remote check-in statuses if run again. It connects directly to Neon; the local NestJS server does not need to be running.

## Deploy as a separate Vercel project

1. Import this repository as a new Vercel project.
2. Set **Root Directory** to `guest`.
3. Select the Vite preset, build command `npm run build`, and output directory `dist`.
4. Add `NEON_DATABASE_URL` under the project's Production environment variables and deploy.
5. Open `/api/health` on the deployed domain. It should return `{"status":"ok","neonConfigured":true}`. This checks that the function runtime starts and the environment variable is present without querying guest data.
6. Open the domain root to use the guest search and check-in page.

If `/api/health` itself returns a Vercel function error, the issue is the Vercel function deployment/runtime. If health succeeds but guest search fails, check the Vercel function logs and confirm that the Neon schema and connection variable are correct.

## Local frontend

From this directory, put `NEON_DATABASE_URL` in the ignored `.env` file and run `npm ci` followed by `npm run dev`. The Vite dev server loads that variable on the server side and uses the same guest API handlers as Vercel; it does not expose the connection string to the browser.
