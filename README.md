# Smart School Safety and Infrastructure Management System

A MERN-stack web app that helps schools report, track and fix safety and infrastructure problems, and gives principals and district officers a clear view of risk. Built for **SDG 4.a: safe, inclusive and effective learning environments**.

Anyone can report a problem by scanning a room's QR label (no login). Staff triage and assign it, technicians fix it, and admins see the whole district. An optional AI assistant writes plain-language briefs and report drafts **from the school's own data**.

## What it does

| Area | Details |
|---|---|
| **Reporting** | Public report page and per-room **QR labels** (no login, photos allowed, rate limited). Staff can also create issues. |
| **Issue workflow** | open → assigned → in progress → resolved (illegal jumps are refused), full status history, priority, photos. |
| **Assets** | Rooms, fire safety, CCTV, ramps and more, with condition tracking and expiry / service reminders. |
| **Audits** | Safety and inclusivity checklists with automatic scores and risk levels. |
| **Emergencies** | SOS alerts broadcast in real time (Socket.io); drill scheduling and logs. |
| **Analytics** | School overview, trends, district ranking and a PDF school report. |
| **AI assistant (optional)** | Weekly safety brief, "ask your data", and an editable compliance-report draft. See [AI.md](AI.md). |

## Roles

| | Admin | Staff | Technician | Public |
|---|---|---|---|---|
| Sees | all schools | own school | issues assigned to them | only the room they scanned |
| Manages schools and users | yes | no | no | no |
| Issues, assets, QR, audits, drills, SOS | all schools | own school | update assigned issues | report only |
| Analytics, PDF reports, AI insights | all schools | own school | no | no |

Every query is scoped to the user's school **on the server**, not just hidden in the interface.

## Project layout
```
smart-school-safety/
  server/        Node.js + Express + MongoDB API (Socket.io for real-time)
  frontend/      React + Vite web app
  render.yaml    Render blueprint (API + web app)
  README.md      this file
  DEPLOY.md      free hosting guide (MongoDB Atlas + Render)
  API.md         every endpoint, who may call it, request fields
  AI.md          how the AI features work, what they send, how to turn them off
  CHANGELOG.md   what changed in this version
```

## Run it locally
You need Node.js 20+ and MongoDB (local, or a free MongoDB Atlas string).

```bash
# 1. Backend
cd server
npm install
cp .env.example .env          # set MONGO_URI and a long random JWT_SECRET
npm run seed                  # demo schools, users and issues (wipes the database!)
npm run dev                   # http://localhost:5000

# 2. Frontend (second terminal)
cd frontend
npm install
cp .env.example .env          # VITE_API_URL=http://localhost:5000/api
npm run dev                   # http://localhost:5173
```

Demo accounts (after `npm run seed`, local development only):

| Role | Email | Password |
|---|---|---|
| Admin | `admin@school.local` | `Admin@12345` |
| Staff | `staff1@school.local` | `Staff@12345` |
| Technician | `tech1@school.local` | `Tech@12345` |

Useful checks: `npm run check:db` (database reachable), `npm run check:ai` (AI key and model valid), `curl http://localhost:5000/api/health`.

## Turn on the AI (optional, free)
Get a key at https://console.groq.com, put it in `server/.env` as `LLM_API_KEY=...`, restart the server and run `npm run check:ai`. Without a key everything else works and the AI pages show a clear "switched off" message. Details and privacy notes are in [AI.md](AI.md).

## Tests
```bash
cd server && npm test
```
Jest + Supertest against a **real MongoDB** (default `mongodb://127.0.0.1:27017/school_safety_test`, override with `MONGO_URI_TEST`). The test database is **dropped** when the suite ends, so never point it at real data. AI calls are mocked, so the tests never touch the internet.

## Deploying
Free hosting with MongoDB Atlas + Render is described step by step in [DEPLOY.md](DEPLOY.md). **Do not run `npm run seed` on a live database**: it wipes data and creates accounts with public passwords. Create your first admin with `npm run create-admin` instead.

## Security notes
- Passwords are hashed; JWTs last 7 days; login is rate limited per IP; disabled accounts are refused even with a valid token.
- Role and school isolation is enforced in the API on every route; public endpoints are rate limited.
- Photos are resized, re-encoded and stripped of EXIF/GPS data before they are stored.
- AI features are read-only: they never change a record, and they never receive photos or user accounts.
- The demo-account box and pre-filled credentials on the login page appear only in development builds.

## Known limitations
- Photos are stored in MongoDB, so they share Atlas's 512 MB free quota. HEIC photos are not supported (browsers normally convert camera photos to JPEG).
- **Self-registration is open.** `POST /api/auth/register` lets anyone create a staff account (they must name a school) or a technician account. Admins can only be created by an admin. Before a public launch, restrict or remove this route so only admins create staff accounts.
- No password-reset email, refresh tokens or email/SMS notifications (real-time alerts use Socket.io only).
- Anonymous and QR reports are rate limited but not otherwise spam-filtered. If a label is abused, regenerate that room's QR code.
- Set `PUBLIC_APP_URL` to the final web address **before printing QR labels**; the address is baked into each code.
- On Render's free plan the API sleeps when idle, so the first request after a quiet period can take 30-60 seconds.
- AI answers can be wrong or incomplete. They are drafts for a person to check, and the screens show the underlying numbers next to the AI text.
- The hosting steps, the AI provider calls and the frontend were not run end to end by the author of this document; use the checks above to verify your own setup.
