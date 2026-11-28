# SchoolSafe Frontend

React + Vite web app for the Smart School Safety & Infrastructure Management System. It talks to the Express/MongoDB API in `../server`.

## Run locally
```bash
# 1. backend (in ../server): npm install, copy .env.example to .env, npm run seed, npm run dev  -> http://localhost:5000
# 2. frontend (this folder):
npm install
cp .env.example .env      # VITE_API_URL=http://localhost:5000/api
npm run dev               # http://localhost:5173
```
Demo logins (after `npm run seed` in the server): admin `admin@school.local / Admin@12345`, staff `staff1@school.local / Staff@12345`, technician `tech1@school.local / Tech@12345`.

## What each role can do
- **Admin**: everything, across all schools (use the school filter in the top bar). Manages schools and users.
- **Staff**: their own school: issues, assets, QR labels, audits, SOS, drills, analytics.
- **Technician**: sees only issues assigned to them, starts work and marks them resolved.
- **AI insights and Compliance report** (admin, staff): weekly brief, ask-your-data, and an editable AI-drafted compliance report that downloads as PDF. Needs `LLM_API_KEY` on the server; see ../AI.md. No photos are ever sent to the AI.
- **Public (no login)**: `/report` (choose a school, describe the problem) and `/r/:token` (opened by scanning a room's QR label).

## Notes
- The JWT is kept in `localStorage`; any 401 from the API signs the user out.
- Real-time SOS alerts and issue updates use Socket.io (`socket.io-client`) on the same host as the API.
- Set `PUBLIC_APP_URL` in the server `.env` to this app's final public URL before printing QR labels.
