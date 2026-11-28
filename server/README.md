# Smart School Safety and Infrastructure Management System: Backend

Node.js + Express + MongoDB (Mongoose) REST API with Socket.io real-time alerts. Part of a MERN project for SDG 4.a (inclusive and safe schools).

## Features
- JWT auth with 3 roles (admin, staff, technician); every query is scoped to the user's school on the server
- Schools, asset registry (condition tracking, expiry and service reminders)
- Issue ticketing with photo upload (photos are compressed and stored **in MongoDB**, so the server needs no persistent disk) and a validated workflow: open → assigned → in_progress → resolved (+ reopen), full status history
- Anonymous issue reporting (no account needed) for students/parents
- **QR labels per room**: bulk-add rooms, print an A4 sheet of labels; scanning a label opens that room's report page (description + photos, no login). Staff can regenerate a leaked label
- Safety and inclusivity audits with automatic scores and risk levels
- SOS alerts broadcast in real time (Socket.io), drill scheduling and logs
- Analytics (overview, school ranking, monthly trend) and per-school PDF reports
- **Optional AI assistant** (weekly brief, ask-your-data, compliance report draft). Text only, read-only, off unless `LLM_API_KEY` is set: see [../AI.md](../AI.md)

## Run it
```bash
npm install
cp .env.example .env        # set MONGO_URI and a long random JWT_SECRET
npm run seed                # optional: demo schools, users, issues (wipes the DB; refuses if users already exist)
npm run create-admin -- you@example.com "Password1!"   # first admin on a fresh/hosted database
npm run dev                 # http://localhost:5000
```
Needs MongoDB running locally **or a MongoDB Atlas connection string in `MONGO_URI`**. Check it with `npm run check:db`. To put it online for free (Atlas + Render), follow **[../DEPLOY.md](../DEPLOY.md)**.
Demo logins after seeding: `admin@school.local / Admin@12345`, `staff1@school.local / Staff@12345`, `tech1@school.local / Tech@12345`.

**Set `PUBLIC_APP_URL` to the web app's final public address *before printing any QR labels*.** It is baked into every printed code; if the domain changes later, old labels stop working (regenerate and reprint).

## Tests
```bash
npm test
```
Jest + Supertest tests (run `npm test` for the current count) run against a **real MongoDB**, not mocks. By default they use `mongodb://127.0.0.1:27017/school_safety_test` (override with `MONGO_URI_TEST`). **The test database is dropped when the suite finishes**, so never point `MONGO_URI_TEST` at real data.

They cover (QR: the generated PNG is decoded back and checked against the expected URL): auth and account lockout, role and school isolation on every resource, the issue workflow including illegal transitions, photo upload validation, anonymous reporting, scoring maths, the AI endpoints (the model is a mocked HTTP response: prompt scoping, validation, error mapping, and a check that no request ever carries an image), real Socket.io broadcasts to the right rooms, drills, analytics numbers and PDF generation.

## Project layout
```
src/
  app.js, server.js, socket.js, seed.js
  config/        env + db connection
  models/        User, School, Asset, Issue, Inspection, Alert, Drill
  controllers/   one per resource
  routes/        all routes in index.js with per-route role checks
  middleware/    auth (JWT + RBAC + school scoping), upload, validation, errors
  utils/         scoring, checklists, pagination, llm client, AI snapshot/insights/compliance draft
tests/           one file per area (photos.test.js covers compression, EXIF stripping and cleanup)
(docs live one level up: ../README.md, ../API.md, ../AI.md, ../DEPLOY.md, ../render.yaml)
```

## Known limitations (be upfront about these in your report)
- Photos are stored in MongoDB (resized to max 1280 px, JPEG quality 75, all EXIF/GPS data stripped), so they share Atlas's 512 MB free quota. Public report endpoints are rate limited, but a determined abuser could still fill the database; watch usage in the Atlas dashboard. iPhone HEIC files are not supported by the image library; browsers normally convert camera photos to JPEG on upload.
- Hosting (Atlas + Render) has not been tested end to end from my environment; `check:db`, the production-mode startup and the DEPLOY.md checklist are how you verify it.
- No password-reset email or refresh tokens; JWTs last 7 days. No email/SMS notifications yet (Socket.io only).
- Anonymous and QR reports are rate limited per IP but not otherwise spam-filtered. Anyone who can see a label can submit a report; if one is abused, regenerate that room's QR.
- QR scanning itself happens in the user's phone camera. The scan *page* (`/r/:token`) is part of the frontend; the backend provides the endpoints.
- The label layout was checked visually on a sample sheet, but print one test page on your own printer before printing the whole school.
