# Christmas Friend Picker

Cloudflare Worker + Durable Object backend, static frontend in `public/`.

- `src/worker.js` - API routes and the `Picker` Durable Object (holds the draw, PINs, lockouts)
- `src/logic.js` - random draw (no self, no repeats) and PIN hashing
- `src/people.json` - participant list
- `public/` - frontend (`index.html` for participants, `admin.html` for the export)

## Run locally
    npm install
    # create .dev.vars with:  ADMIN_USER=...  and  ADMIN_PASSWORD=...
    npm run dev          # http://localhost:8787

## Deploy
    npx wrangler secret put ADMIN_USER
    npx wrangler secret put ADMIN_PASSWORD
    npm run deploy

Admin page: `/admin.html`. API: `GET /api/admin/export`, `GET /api/admin/export.csv`,
`POST /api/admin/reset` (all HTTP Basic auth).
Editing `people.json` after people have drawn is refused until an admin resets.
