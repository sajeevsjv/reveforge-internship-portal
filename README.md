# Reveforge Internship Portal (MERN)

One-day internship program held at the Reveforge office. Students from many colleges are imported from CSV and selectively called for a specific day. Each student attends **only once** (students are added to a day only after they confirm; students who were absent can be added again on a later day) and is evaluated on Aptitude & Logical, Group Discussion and HR Interview.

## Run locally

Requirements: Node 20+ and MongoDB running on `mongodb://127.0.0.1:27017`.

```bash
# API (http://localhost:5000)
cd server
npm install
cp .env.example .env      # then set JWT_SECRET and the admin login
npm run seed:admin        # creates the admin from ADMIN_* in .env (add -- --reset to update it)
npm run dev

# Web app (http://localhost:5173)
cd client
npm install
npm run dev
```

Import a CSV or .xlsx from the command line (optional): `npm run import:csv -- path/to/file.csv` (in `server/`).

## Student file format (Excel .xlsx or CSV)

Required columns: **Name, Phone, College, Course**.
Optional: Email, Branch/Department, Year, Year of passing, Interested in, Place.
Header names are matched flexibly (e.g. `Mobile`, `Phone No`, `Branch`, `Dept`), and other columns are ignored.

- Students are matched by **phone number** (unique across all colleges).
- Re-importing updates profile fields only. It never changes a student's internship status.
- Values are cleaned: `3rd year` becomes 3, `BSC CS` becomes Computer Science, names are title-cased, invalid emails are dropped with a warning.

## Deployment

The frontend finds the API through `VITE_API_URL` (see `client/.env.example`). It is read when you run `npm run build`, so rebuild after changing it.

Static hosts (Netlify, Vercel, etc.) must serve `index.html` for every route, or refreshing a page like `/login` gives a 404. For Netlify this is handled by `client/public/_redirects` (copied into `dist` on build). On Netlify use base `client`, build `npm run build`, publish `dist`.

### Netlify (frontend) + Render (API) - current setup
`client/public/_redirects` makes Netlify forward `/api/*` to the Render API, so the browser sees one site and the login cookie always works.
- Netlify: no `VITE_API_URL` (remove it if set), then redeploy.
- Render: start command `npm start` (not `npm run dev`); environment `NODE_ENV=production`, `CLIENT_URL=https://reveforge-internship-portal.netlify.app`, `COOKIE_SAMESITE=lax`, plus `MONGO_URI`, `JWT_SECRET`, `ADMIN_*`.
- If the Render URL changes, update the `/api/*` line in `client/public/_redirects`.

### Option A: same domain (recommended)
Serve `client/dist` and the API from one domain, with Nginx (or similar) forwarding `/api` to Node.
- client: leave `VITE_API_URL` empty, then run `npm run build`
- server `.env`: `NODE_ENV=production`, `CLIENT_URL=https://portal.reveforge.com`, `COOKIE_SAMESITE=lax`

### Option B: separate domains
For example, the frontend at `https://portal.reveforge.com` and the API at `https://api.reveforge.com`.
- client `.env.production`: `VITE_API_URL=https://api.reveforge.com`, then run `npm run build`
- server `.env`: `NODE_ENV=production`, `CLIENT_URL=https://portal.reveforge.com`
- `COOKIE_SAMESITE`:
  - `lax` when both are subdomains of one domain, as above (works in every browser).
  - `none` only for unrelated domains (e.g. `*.vercel.app` + `*.onrender.com`). HTTPS is required, and some browsers (Safari, Chrome with third-party cookies blocked) may block the login cookie, so prefer subdomains of your own domain.

### Server settings for production
| Variable | Meaning |
|---|---|
| `NODE_ENV=production` | Secure (HTTPS-only) cookies, quieter logs |
| `CLIENT_URL` | Frontend address(es) allowed by CORS, comma-separated, no trailing slash |
| `COOKIE_SAMESITE` | `lax` (default) or `none` (unrelated domains, HTTPS only) |
| `TRUST_PROXY` | Number of proxies in front of Node; defaults to `1` in production |
| `JWT_SECRET` | Long random string; never reuse the development one |

### Single-page app routing
Pages like `/days/123` are handled by React, so the static host must serve `index.html` for unknown paths.
- Nginx: `try_files $uri /index.html;`
- Vercel: add a rewrite to `/index.html`
- Netlify: add `public/_redirects` containing `/* /index.html 200`

## Status

- [x] Phase 1–2: auth (admin/evaluator), colleges, students, CSV import with preview, search & filters, dashboard
- [x] Phase 3: internship days, selecting & assigning confirmed students (filters, random pick, per-college cap, seat limit), attendance (admin or the day's evaluators), participant CSV export
- [x] Assign students to an internship day from an Excel/CSV list (matched by phone, preview first, can add new students)
- [x] Phase 4: marks entry grid (aptitude / GD / HR) with automatic total and percentage (assessment only, no pass/fail or grade); evaluator accounts assigned per day; change password
- [x] Phase 5–6: Reports page (search by student details + internship + marks), PDF student scorecard, PDF/Excel result sheet per internship day, PDF/Excel export of any search
