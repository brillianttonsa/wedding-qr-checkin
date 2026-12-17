# Gather wedding check-in frontend

Responsive React app for the wedding administrator and admission guards. The code is split into API, authentication, shared components, guest-management features, and page modules under `src/`.

## Local development

1. Start the backend on port `3000` and ensure its PostgreSQL migrations and users are ready. See [`../backend/README.md`](../backend/README.md).
2. From `frontend/`, install and start Vite:

   ```powershell
   npm ci
   npm run dev -- --host 0.0.0.0
   ```

3. Open the Vite URL, sign in with an admin or guard account, and use the role-appropriate workspace. During development, `/api` requests are proxied to `http://localhost:3000`.

Set `VITE_API_BASE_URL` when the API is not at the same origin or when building for deployment. For example, use `https://your-api.example.com/api`. Do not put credentials in frontend environment variables.

## Pages

- `/login` — shared sign-in page for admin and guards.
- `/admin` — guest search/filter, attendance cards, register/edit/import, QR and invitation-card downloads, bulk QR ZIP, issue/reissue/revoke.
- `/scanner` — guard camera scanner, manual token/URL entry, verification, guest identity review, and explicit admission confirmation.
- `/guard` — separate remote guard login and Neon-backed check-in list, served by Vercel functions in this frontend project.
- `/check-in?token=...` — QR destination that forwards its token to the authenticated scanner. A guard signs in before the token is verified.

The scanner uses `@zxing/browser`. Camera access works on `localhost` for development and requires HTTPS on a phone or production host. Admission remains online-only; the PWA caches the application shell, not check-in API responses.

## Remote guard check-in on Vercel

The remote guard page uses Vercel serverless functions under `api/` to authenticate guards and read/update a separate Neon database. The Neon connection string and cookie-signing secret are server-only variables; never rename them with a `VITE_` prefix or put them in browser code.

1. In Neon, open the SQL Editor and run [`neon/schema.sql`](./neon/schema.sql).
2. In Vercel, import this repository and set **Root Directory** to `frontend`. Use the Vite preset, `npm run build`, and `dist` as the output directory. The `api/guard/` functions deploy with the frontend; `vercel.json` rewrites the client-side app routes to the Vite entry page. The NestJS backend is not deployed by this setup.
3. Configure these Vercel environment variables for the Production environment:
   - `NEON_DATABASE_URL` — Neon pooled PostgreSQL connection string.
   - `GUARD_SESSION_SECRET` — at least 32 random bytes. Generate one locally with `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"`.
4. To create or reset the shared guard PIN, set `NEON_DATABASE_URL` in a local terminal and run `node scripts/set-remote-guard-pin.mjs` from `frontend/`. The script prompts for a 6–12 digit PIN twice without displaying it, then stores only a bcrypt hash in the existing `remote_guards` table under the `shared_guard` account.
5. To copy the current local guest roster, use the local Admin page to download **M list** and **F list** spreadsheets. With `NEON_DATABASE_URL` set in the process environment, run from `backend/`:

   ```powershell
   node scripts/import-guests-to-neon.mjs ./male-roster.xlsx ./female-roster.xlsx
   ```

   Put `NEON_DATABASE_URL` in `backend/.env` first. The importer reads the `Name`, `Gender`, and `Who` columns, skips duplicate identities, and does not change remote check-in statuses if run again. The `./` paths also work in Git Bash; Windows-style `.\` is for PowerShell.
6. Visit `https://<your-vercel-domain>/guard` on each guard's phone or computer and enter the shared PIN. Search the guest name and use **Confirm entry**. Neon performs a conditional update, so simultaneous attempts can produce only one successful check-in; the later guard sees an already-checked-in response. The page has a manual refresh button and does not run scheduled synchronization.

### Optional manual sync into local PostgreSQL

The Neon guard check-in flow remains in the Vercel frontend project. To copy confirmed arrivals into the separate local PostgreSQL database, set the same `NEON_DATABASE_URL` in `backend/.env` (see [`../backend/.env.example`](../backend/.env.example)), start the local backend, and click **Update from Neon** in the local Admin page. The NestJS route is admin-only and is called only by that button. It matches normalized name + gender + Who, records arrivals with the existing atomic local check-in service, and reports unmatched/ambiguous guests without changing them. No polling or scheduled sync is performed.

If `NEON_DATABASE_URL` is not configured in the local backend, the remote Vercel check-in page still works; only this optional manual local sync is unavailable.

## Build and lint

```powershell
npm run build
npm run lint
```
