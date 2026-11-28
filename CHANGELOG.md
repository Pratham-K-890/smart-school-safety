# Changelog

## This version

### Added
- **AI insights page**: weekly safety brief and "ask your data" (`GET /api/ai/brief`, `POST /api/ai/ask`).
- **Compliance report page**: AI-drafted narrative that staff edit, then download as PDF (`POST /api/reports/school/:id/narrative`, `.../narrative.pdf`).
- `LLM_API_KEY`, `LLM_BASE_URL`, `LLM_MODEL`, `LLM_TIMEOUT_MS` settings; `npm run check:ai`; AI status in `/api/health`.
- Real-time updates in the web app (SOS alerts and issue changes) through Socket.io.
- Password change dialog, school filter for admins, QR label viewer/printing, QR sheet and school report PDF downloads, analytics charts.
- Documentation: `README.md`, `API.md`, `AI.md`, `DEPLOY.md`, this changelog.
- Deployment files: `render.yaml` (API + web app), SPA rewrite rules for Render, Netlify and Vercel, a favicon.

### Changed
- **Frontend rewritten against the real API**: correct asset types, SOS endpoint, status transitions, school pickers for admins, technician dropdowns, public report page with a school list. Login now redirects to the dashboard.
- Login page shows demo accounts and pre-fills credentials only in development builds.
- `README`/`DEPLOY` rewritten; project folders renamed to `server/` and `frontend/`.

### Removed
- **Repair cost estimation** (catalog price ranges, live shopping prices, AI classification, "this could be…" box, actual cost and quantity fields, cost figures in analytics and PDF). It produced unreliable numbers and has been taken out completely.
- **Photo analysis by AI** was considered and dropped: no image is ever sent to an AI provider.

### Database note
Old issues may still carry stored `costEstimate`, `actualCost`, `quantity` or `diagnosis` fields. The application ignores them.
