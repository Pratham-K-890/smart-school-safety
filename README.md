# Smart School Safety and Infrastructure Management System

A MERN-stack web app that helps schools report, track and fix safety and infrastructure problems, and gives principals and district officers a clear view of risk. Built for **SDG 4.a: safe, inclusive and effective learning environments**.

Anyone can report a problem by scanning a room's QR label (no login needed). Staff triage and assign it, technicians fix it, and admins see every school. An optional AI assistant writes plain-language briefs and report drafts **from the school's own data**.

---

## Contents
1. [Features](#features)
2. [Roles](#roles)
3. [Tech stack and layout](#tech-stack-and-layout)
4. [Run it locally](#run-it-locally)
5. [AI assistant (optional)](#ai-assistant-optional)
6. [API overview](#api-overview)
7. [Deploying for free](#deploying-for-free)
8. [Tests](#tests)
9. [Security notes](#security-notes)
10. [Known limitations](#known-limitations)

---

## Features

| Area | Details |
|---|---|
| **Reporting** | Public report page and per-room **QR labels** (no login, photos allowed, rate limited). Staff can also create issues. |
| **Issue workflow** | Open → Assigned → In progress → Resolved. Illegal jumps are refused, with full status history, priority and photos. A resolved issue can be reopened. |
| **Assets** | Rooms, fire safety, CCTV, ramps and more, with condition tracking and expiry / service reminders. |
| **QR labels** | Bulk-create rooms, print an A4 sheet of labels, regenerate a label if it is abused. |
| **Audits** | Safety and inclusivity checklists with automatic scores and risk levels. |
| **Emergencies** | SOS alerts broadcast in real time (Socket.io), plus drill scheduling and logs. |
| **Analytics** | School overview, monthly trend, district ranking and a PDF school report. |
| **AI assistant (optional)** | Weekly safety brief, "ask your data", and an editable compliance-report draft. |

## Roles

| | Admin | Staff | Technician | Public |
|---|---|---|---|---|
| Sees | all schools | own school | issues assigned to them | only the room they scanned |
| Manages schools and users | yes | no | no | no |
| Issues, assets, QR, audits, drills, SOS | all schools | own school | update assigned issues | report only |
| Analytics, PDF reports, AI pages | all schools | own school | no | no |

Every query is limited to the user's school **on the server**, not only hidden in the interface.

## Tech stack and layout

- **Backend:** Node.js, Express, MongoDB (Mongoose), JWT auth, Socket.io, PDFKit, Sharp (photo processing)
- **Frontend:** React, Vite, React Router, lucide-react icons
- **Optional AI:** any OpenAI-compatible chat API (default: Groq)

```
smart-school-safety/
  server/        REST API + Socket.io
    src/         config, models, controllers, routes, middleware, utils, scripts
    tests/       Jest + Supertest tests
  frontend/      React web app
    src/pages/   Dashboard, Issues, Assets, Audits, Alerts, Drills, Schools, Users,
                 Analytics, Insights (AI), Compliance (AI), public report and QR pages
  render.yaml    Render blueprint (API + web app)
  README.md      this file
```

---

## Run it locally

You need **Node.js 20+** and **MongoDB** (installed locally, or a free MongoDB Atlas connection string).

```bash
# 1. Backend
cd server
npm install
cp .env.example .env          # set MONGO_URI and a long random JWT_SECRET
npm run seed                  # demo schools, users and issues (WIPES the database)
npm run dev                   # http://localhost:5000

# 2. Frontend (second terminal)
cd frontend
npm install
cp .env.example .env          # VITE_API_URL=http://localhost:5000/api
npm run dev                   # http://localhost:5173
```

**Demo accounts** (created by `npm run seed`; shown on the login page in development only):

| Role | Email | Password |
|---|---|---|
| Admin | `admin@school.local` | `Admin@12345` |
| Staff | `staff1@school.local` | `Staff@12345` |
| Technician | `tech1@school.local` | `Tech@12345` |

Useful commands in `server/`:

| Command | Purpose |
|---|---|
| `npm run check:db` | Checks that the database is reachable |
| `npm run check:ai` | Checks the AI key and model |
| `npm run create-admin -- you@example.com "Password1!" "Your Name"` | Creates an admin on a fresh or hosted database |
| `npm test` | Runs the test suite |

Quick health check: open `http://localhost:5000/api/health`. It should show `"db":"connected"`.

### How to close an issue
Closing means marking it **Resolved**. On the Issues page: **Assign** a technician → **Start work** → **Resolve**. Use **Reopen** if it was closed by mistake. Filter by status *Resolved* to see closed issues.

---

## AI assistant (optional)

The AI is **off unless `LLM_API_KEY` is set** on the server. Everything else works without it, and the AI pages show a clear "switched off" message.

### What it does
| Feature | Where | Description |
|---|---|---|
| **Weekly safety brief** | AI insights | Turns the latest numbers into a short summary: needs attention / progress / coming up. |
| **Ask your data** | AI insights | Answers questions such as "Which school has the most critical open issues?" using only the same numbers. If the data does not contain the answer, it says so. |
| **Compliance report draft** | Compliance report | Drafts the narrative (summary, strengths, gaps, inclusivity note, actions) for the district office. A person edits it, then downloads a PDF. |

### Design rules
1. **The AI writes words; the database supplies the numbers.** Counts, scores and dates are computed by the server and shown next to the AI text. The prompts forbid inventing numbers, causes or costs.
2. **Read-only.** The AI cannot create, change or delete anything.
3. **A person decides.** The compliance draft is editable and marked DRAFT, and the PDF header numbers come from the database, not from the edited text.
4. **Untrusted text stays data.** Issue titles written by the public are cleaned and shortened, and the model is told never to follow instructions inside them.
5. **Output is validated.** Unusable AI output becomes a clear error, never a half-filled report.

### What is sent to the AI provider
- Counts of issues, assets, alerts and drills; audit and risk scores; drill dates; school names.
- Up to five short issue titles (80 characters) for the "oldest open" and "critical open" lists. **Titles are written by the public**, so tell people not to put personal details in them.
- For the compliance draft: counts, checklist items not met, and names of assets in poor condition.

### What is never sent
- **Photos or any image.** No request to the AI ever carries an image.
- User accounts, emails, phone numbers or passwords.
- Reporter names (anonymous reports carry none).

### Setup
1. Create a free key at https://console.groq.com (any OpenAI-compatible provider also works).
2. In `server/.env`:
   ```
   LLM_API_KEY=your-key
   # LLM_BASE_URL=https://api.groq.com/openai/v1   (default)
   # LLM_MODEL=llama-3.3-70b-versatile              (default)
   ```
3. Restart the server and run `npm run check:ai`. `/api/health` also reports `"ai":{"enabled":true,...}`.

To switch the AI off, delete `LLM_API_KEY` and restart.

### If something goes wrong
| Situation | What the user sees |
|---|---|
| No API key | 503 "AI features are switched off" |
| Provider rate limit | 429 "The AI service is busy, try again in a minute" |
| Bad key or wrong model name | 502, with a hint to run `npm run check:ai` |
| Slow or unreachable provider | 502 after the timeout (`LLM_TIMEOUT_MS`, default 30 s) |
| Unreadable AI answer | 502 "unexpected format, please try again" |

Small and free models can misread data or write awkward sentences, so always compare the text with the figures shown beside it. Output is English only.

---

## API overview

Base URL: `http://localhost:5000/api`. Success responses look like `{ "data": ... }`, lists add `total`, `page` and `limit`, and errors look like `{ "error": { "message": "..." } }`. Send `Authorization: Bearer <token>` (from login). Staff and technicians are always limited to their own school, and admins can add `?school=<id>` to filter. Routes that take photos accept `multipart/form-data` with up to 5 files in the field `photos`.

**Public (no token)**

| Method | Path | Notes |
|---|---|---|
| GET | `/health` | `{status, db, ai}` |
| GET | `/public/schools` | Schools for the public report form |
| POST | `/issues/anonymous` | `school, title, description, category, photos` (rate limited) |
| GET | `/public/qr/:token` | Room details and open issues for the scan page |
| POST | `/public/qr/:token/issues` | `description, title?, photos` (rate limited) |
| GET | `/photos/:key` | A stored photo |
| POST | `/auth/login` | `{email, password}` → `{token, user}` |
| POST | `/auth/register` | Creates a staff (needs `school`) or technician account |

**Signed in**

| Area | Endpoints (access) |
|---|---|
| Account | `GET /auth/me`, `PATCH /auth/password` (any) |
| Users | `GET /users/technicians` (admin, staff); `GET/POST /users`, `PATCH /users/:id` (admin) |
| Schools | `GET /schools`, `GET /schools/:id`, `GET /schools/:id/score` (any); `POST /schools`, `PATCH /schools/:id` (admin); `GET /schools/:id/qr-sheet.pdf` (admin, staff) |
| Assets | `GET /assets`, `GET /assets/due`, `GET /assets/:id` (any); `POST /assets`, `POST /assets/bulk`, `PATCH/DELETE /assets/:id` (admin, staff); `GET /assets/:id/qr`, `GET /assets/:id/qr.png`, `POST /assets/:id/qr/regenerate` (admin, staff) |
| Issues | `GET /issues`, `GET /issues/:id`, `POST /issues` (any); `PATCH /issues/:id`, `PATCH /issues/:id/assign` (admin, staff); `PATCH /issues/:id/status` (any with access) |
| Audits | `GET /inspections/templates` (any); `GET/POST /inspections`, `GET /inspections/:id` (admin, staff) |
| Alerts | `POST /alerts/sos`, `GET /alerts` (any); `PATCH /alerts/:id/resolve` (admin, staff) |
| Drills | `GET /drills` (any); `POST /drills`, `PATCH /drills/:id`, `PATCH /drills/:id/complete` (admin, staff) |
| Analytics | `GET /analytics/overview`, `GET /analytics/issues-by-month` (admin, staff); `GET /analytics/ranking` (admin) |
| Reports | `GET /reports/school/:id/pdf` (admin, staff) |
| AI | `GET /ai/brief`, `POST /ai/ask`, `POST /reports/school/:id/narrative`, `POST /reports/school/:id/narrative.pdf` (admin, staff; 503 unless AI is on) |

**Values**
- Issue statuses: `open, assigned, in_progress, resolved`. Allowed moves: assign → in_progress → resolved, and resolved → open (reopen).
- Issue categories: `safety, infrastructure, accessibility, sanitation, electrical, other`. Priorities: `low, medium, high, critical`.
- Asset types: `classroom, lab, toilet, ramp, lift, fire_extinguisher, fire_alarm, cctv, first_aid_kit, water_supply, electrical, exit, furniture, other`. Conditions: `good, fair, poor, critical`.
- Alert types: `sos, fire, medical, security, other`. Drill types: `fire, earthquake, evacuation, lockdown, other`.
- Admins must send a `school` field when creating issues, assets, audits, drills and alerts.

**Real-time (Socket.io).** Connect to the API origin with `auth: { token }`. Events: `alert:new`, `alert:resolved`, `issue:new`, `issue:updated`. Clients only receive events for their own school, and admins receive all.

---

## Deploying for free

Three pieces: **database** (MongoDB Atlas, free M0), **API** (Render web service from `server/`) and **web app** (Render static site from `frontend/`). The file `render.yaml` describes both Render services.

### 1. Put the code on GitHub
Push this folder so that `server/`, `frontend/` and `render.yaml` are at the **top level** of the repo. `.env` files and `node_modules` are git-ignored.

### 2. MongoDB Atlas
1. Create a free account and a free **M0** cluster at https://cloud.mongodb.com.
2. **Database Access:** add a user with a password (letters and numbers only avoids escaping problems).
3. **Network Access:** allow access from anywhere (`0.0.0.0/0`). Render's free IPs change, so this is required.
4. **Connect → Drivers:** copy the connection string and add a database name at the end:
   `mongodb+srv://USER:PASSWORD@cluster0.xxxxx.mongodb.net/school_safety`

### 3. Render (API and web app)
1. At https://render.com choose **New + → Blueprint** and select your repo. Render reads `render.yaml` and proposes two services.
2. Fill in the values it asks for. Use any placeholder for the three URL values for now:

| Service | Variable | Value |
|---|---|---|
| API | `MONGO_URI` | the Atlas string from step 2 |
| API | `JWT_SECRET` | generated automatically |
| API | `CLIENT_ORIGIN` | the web app's URL, `https`, no trailing slash |
| API | `PUBLIC_APP_URL` | the same web URL (it is printed inside every QR label) |
| API | `LLM_API_KEY` | your Groq key (optional; leave empty to switch AI off) |
| Web | `VITE_API_URL` | the API URL plus `/api`, e.g. `https://school-safety-api.onrender.com/api` |

3. Click **Apply**. When both are live, note the real addresses, for example `https://school-safety-api.onrender.com` and `https://school-safety-web.onrender.com`.
4. Set the real values in each service's **Environment** tab, then redeploy. The web app bakes `VITE_API_URL` in at build time, so after changing it use **Manual Deploy → Clear build cache & deploy**.

### 4. Create the first admin
**Do not run `npm run seed` on a live database.** It wipes the data and creates accounts with public passwords. Instead, from your own computer, put the Atlas string in `server/.env` temporarily and run:
```bash
cd server
npm run check:db
npm run create-admin -- you@example.com "AStrongPassword123" "Your Name"
```
Then sign in on the web app, add your schools on **Schools**, and create staff and technician accounts on **Users**.

### 5. Check that it works
- `https://<your-api>/api/health` shows `"db":"connected"` (and `"ai":{"enabled":true,...}` if you set the AI key).
- Open the web URL, sign in, and try the public form at `/report`.
- If you set an AI key, run `npm run check:ai` once, then open **AI insights**.

### 6. Before printing QR labels
`PUBLIC_APP_URL` is baked into every printed QR code. Make sure it is your final web address (custom domain included) **before** printing. If the domain changes later, regenerate and reprint the labels.

### Troubleshooting
| Symptom | Fix |
|---|---|
| Login says "Cannot reach the server" | `VITE_API_URL` is wrong, or you didn't redeploy the web app after changing it. It must end in `/api`. |
| Browser console shows a CORS error | `CLIENT_ORIGIN` must equal the web URL exactly (https, no trailing slash). Several URLs can be comma-separated. |
| API fails to start and mentions Mongo | Atlas Network Access is not `0.0.0.0/0`, the password is wrong, or `/school_safety` is missing from the URI. |
| First request after a while takes 30-60 s | Normal on Render's free plan (the API sleeps when idle). |
| Refreshing `/issues` shows "Not Found" | The rewrite rule is missing. It is in `render.yaml`, `frontend/public/_redirects` and `frontend/vercel.json`. |
| Photos fill the database | Photos live in Atlas (free quota 512 MB). Watch usage in the Atlas dashboard. |

**Alternative:** keep the API on Render and put the web app on Vercel or Netlify (root directory `frontend`, build `npm run build`, output `dist`, variable `VITE_API_URL`). The rewrite rules are already included. Use that site's address for `CLIENT_ORIGIN` and `PUBLIC_APP_URL`.

---

## Tests

```bash
cd server && npm test
```
Jest + Supertest run against a **real MongoDB** (default `mongodb://127.0.0.1:27017/school_safety_test`; override with `MONGO_URI_TEST`). **The test database is dropped when the suite ends**, so never point it at real data. AI calls are mocked, so the tests never use the internet. They cover auth, role and school isolation, the issue workflow, photo handling, anonymous reporting, QR labels, scoring, audits, alerts, drills, analytics, PDF generation and the AI endpoints (including a check that no AI request ever carries an image).

## Security notes
- Passwords are hashed; JWTs last 7 days; login is rate limited per IP; disabled accounts are refused even with a valid token.
- Role and school isolation is enforced in the API on every route, and public endpoints are rate limited.
- Photos are resized, re-encoded and stripped of EXIF/GPS data before they are stored.
- AI features are read-only and never receive photos or user accounts.
- The demo-account box and pre-filled credentials on the login page appear only in development builds.

## Known limitations
- **Self-registration is open.** `POST /api/auth/register` lets anyone create a staff account for any school (they must name a school) or a technician account. Admins can only be created by an admin. Restrict or remove this route before a public launch.
- Photos are stored in MongoDB, so they share Atlas's 512 MB free quota. HEIC photos are not supported (browsers normally convert camera photos to JPEG).
- No password-reset email, refresh tokens or email/SMS notifications (real-time alerts use Socket.io only).
- Anonymous and QR reports are rate limited but not otherwise spam-filtered. If a label is abused, regenerate that room's QR.
- On Render's free plan the API sleeps when idle, so the first request after a quiet period is slow.
- AI answers can be wrong or incomplete, so they are drafts for a person to check.
- Repair cost estimation was built and then removed because its numbers were unreliable, and AI analysis of photos was dropped so that no image is ever sent to an AI provider.
- The hosting steps and the AI provider calls were not run end to end by the author; use the checks above to verify your own setup.
