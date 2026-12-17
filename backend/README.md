# Wedding QR Check-in API

NestJS REST API for individual wedding guest invitations, QR downloads, guard admission, and attendance statistics. PostgreSQL is the source of truth; QR PNGs are kept in configurable filesystem storage.

## Local setup

Run commands from `backend/`:

```powershell
npm ci
```

Set these variables in `backend/.env` or in the process environment. Keep real credentials out of source control.

```dotenv
POSTGRES_URL=postgresql://user:password@localhost:5432/wedding
JWT_SECRET=replace-with-at-least-32-random-characters
CORS_ORIGIN=http://localhost:5173
QR_BASE_URL=http://localhost:5173/check-in
STORAGE_DIR=./storage
PORT=3000
JWT_EXPIRES_IN=8h
THROTTLE_TTL_MS=60000
THROTTLE_LIMIT=600
SEED_ADMIN_PASSWORD=replace-with-a-strong-password
SEED_GUARD_1_PASSWORD=replace-with-a-strong-password
SEED_GUARD_2_PASSWORD=replace-with-a-strong-password
```

`QR_BASE_URL` is where a scanned QR sends the browser; it should be the frontend's check-in route. Use an HTTPS URL in production. The three seed passwords are required only when running the seed command.
The API allows 600 requests per minute by default to support busy guest check-in and admin use. Set `THROTTLE_LIMIT` to a higher value in the deployment environment if needed; login remains separately limited to 5 attempts per minute.
`NEON_DATABASE_URL` is optional and is used only by `POST /api/neon-sync/check-ins` when an administrator manually requests synchronization from the Vercel-hosted remote guard list. Keep it in the local backend environment only; it is not a Vite variable and the NestJS backend does not need to be publicly deployed.

Apply migrations and create the initial administrator and two guard accounts:

```powershell
npm run db:migrate
npm run db:seed
```

The seed command hashes passwords with Argon2 and does not overwrite existing accounts. To change an account password later, use a dedicated credential-management process rather than rerunning the seed.

Start the API:

```powershell
npm run start:dev
```

Swagger is available at `http://localhost:3000/api/docs`; health is available at `GET /api/health`.

## API outline

- `POST /api/auth/login` — obtain a short-lived bearer token; login is rate-limited.
- `GET /api/auth/me` — return the authenticated principal.
- `POST /api/guests` or `POST /api/invitations/register` — equivalent routes; create an individual guest and issue a QR invitation.
- `GET /api/guests` — search/filter the guest list; includes gender and Who details, an active invitation's ID, and QR download URL; admin only, newest guests first.
- `GET /api/guests/export?gender=M|F` — download an alphabetized Excel roster with S/N, Name, Gender, and Who columns; admin only.
- `PATCH /api/guests/:id/card-sent` — save whether the guest's invitation card has been sent; admin only.
- `DELETE /api/guests` — delete all guests, invitations, check-in records, and stored QR/card PNGs; admin only. Login accounts are preserved.
- `PATCH /api/guests/:id` — update guest details; admin only.
- `POST /api/invitations/import` — import CSV/XLSX rows with `full_name`; admin only.
- `POST /api/invitations/import/archive` — download QR images and generated invitation cards for selected successful import IDs as one ZIP; admin only.
- `POST /api/invitations/group-cards` — download invitation cards for a Who group; set `notSentOnly: true` to include only guests whose card is not marked sent; admin only.
- `GET /api/invitations/:id/qr` and `GET /api/invitations/qr/all` — download active QR PNGs individually or as a ZIP; admin only.
- `DELETE /api/invitations/qr/all` — remove every invitation and associated check-in record, and delete stored QR PNGs; admin only. Download the QR ZIP before calling this if an archive is needed.
- `GET /api/invitations/:id/card` — generate, store, and download the guest's invitation card using the active project QR; admin only.
- `GET /api/invitations/card/all` — download all active invitation cards as a ZIP; admin only.
- `DELETE /api/invitations/card/all` — delete stored invitation-card PNGs without changing guest, invitation, or check-in records; admin only.
- `POST /api/invitations/guest/:guestId/issue` — issue a QR for an existing guest who has no active invitation.
- `POST /api/invitations/guest/:guestId/reissue` — revoke the prior credential and issue a replacement; requires a reason.
- `POST /api/invitations/guest/:guestId/revoke` — revoke an active invitation; requires a reason.
- `POST /api/check-ins/verify` — check a scanned token without admitting the guest; guard or admin.
- `POST /api/check-ins/confirm` — atomically record an admission; guard or admin.
- `GET /api/check-ins/guests?search=<name>` — search up to 50 guests awaiting check-in by name; guard or admin.
- `POST /api/check-ins/guest/:guestId/confirm` — atomically check in a selected guest by name without scanning; guard or admin, requires an active invitation and an idempotency UUID.
- `GET /api/dashboard/statistics` — attendance counts; admin only.
- `POST /api/neon-sync/check-ins` — manually retrieve confirmed Neon check-ins and record exact, unambiguous matches through the local check-in service; admin only.

Send `Authorization: Bearer <accessToken>` for protected endpoints. Guard accounts can access verification, guest name search for admission, and admission only. A successful confirmation requires an idempotency UUID; the database also enforces one check-in per invitation.

Guest registration and spreadsheet imports require `full_name`, `gender` (`M` or `F`), and `who` columns. Guest names are deduplicated case-insensitively with repeated whitespace normalized; duplicate rows in one import are reported and skipped. The Who field is a free-text group/source label, and its guest-list filter updates as labels are added. Existing guests can be updated with these fields in the edit form; existing records keep their current values until edited. After import, use the import summary's download button to save a ZIP containing only the newly imported guests' QR codes and cards.

## Manual guest-to-check-in test

1. Log in using `POST /api/auth/login`, then use the returned `accessToken` as a Bearer token.
2. Register with either `POST /api/guests` **or** `POST /api/invitations/register` (not both). A successful response contains `guest`, `invitation.id`, and `qrDownloadUrl`.
3. Fetch the PNG using `GET /api/invitations/:id/qr`, substituting `invitation.id` from the response. The endpoint returns an `image/png` file; it does not embed the image in the registration JSON. New filenames include a sanitized guest name and a unique invitation suffix, such as `Ahmed_Mohamed_<invitation-id>.png`. With `STORAGE_DIR=./storage` and the API started from `backend/`, new files are stored under `backend/storage/qr-codes/`. Existing files keep their stored names, but their API downloads use the guest's name.
4. Scan the downloaded PNG to read its opaque `token`, then call `POST /api/check-ins/verify` with `{"token":"<token>"}`. A valid invitation returns `status: "VALID"` and the guest's name; verification does not check the guest in.
5. After visually confirming the guest, call `POST /api/check-ins/confirm` with `{"token":"<token>","idempotencyKey":"<new-uuid>"}`. A successful admission returns `status: "CONFIRMED"`.

To issue an invitation for an existing guest, use `GET /api/guests`; if its `qrDownloadUrl` is null, use `POST /api/invitations/guest/:guestId/issue`. If the guest already has an active invitation, use its QR URL from the guest list instead of issuing another one.

The other invitation routes support specific admin tasks: `import` registers a spreadsheet, `qr/all` downloads all active QR images, `reissue` replaces a lost/compromised invitation, and `revoke` disables an invitation without replacement. Reissue and revoke require a reason and are not allowed after check-in.

## Storage and deployment

The storage service creates `qr-codes/`, `invitation-cards/`, and `templates/` under `STORAGE_DIR`. Place the blank card template at `templates/card_template.png`. QR files are not served as public static assets; downloads go through authenticated API routes. The database stores token hashes, never plaintext QR tokens. Downloading a card uses the guest's active QR PNG as-is, writes the composed image to `invitation-cards/`, and returns it as an authenticated download. Reissuing or revoking an invitation removes its stored card, if one was generated.

Render's default filesystem is ephemeral. Configure a persistent disk and point `STORAGE_DIR` at its mount path if QR images must survive restarts or deployments. PostgreSQL remains authoritative for guest and admission data.

To generate a card from the command line, pass the registered guest name and an existing QR PNG filename from `qr-codes/`:

```powershell
npx ts-node src/make-card.ts "Ahmed Mohamed" "Ahmed_Mohamed_<invitation-id>.png"
```

The script uses `templates/card_template.png` and saves the result under `invitation-cards/`. In the admin frontend, use the card icon in a guest's row or choose **Download card** after registering or reissuing an invitation.

## Validation

```powershell
npm run build
npm test -- --runInBand
```
