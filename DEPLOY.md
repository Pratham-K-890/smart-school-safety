# Deploying Smart School Safety (free: MongoDB Atlas + Render)

Three pieces: **database** (MongoDB Atlas), **API** (`server/`, Render web service), **web app** (`frontend/`, Render static site).

## 1. Put the code on GitHub
Push the whole `smart-school-safety` folder (with `server/`, `frontend/`, `render.yaml` at the top level) to one GitHub repo. `.env` files and `node_modules` are git-ignored, so no secrets are uploaded.

## 2. MongoDB Atlas (database)
1. Create a free account and a free **M0** cluster at https://cloud.mongodb.com.
2. **Database Access** -> add a user with a password (letters and numbers only avoids escaping problems).
3. **Network Access** -> Add IP address -> **Allow access from anywhere** (`0.0.0.0/0`). Render's free IPs change, so this is required.
4. **Connect -> Drivers** -> copy the string and add a database name:
   `mongodb+srv://USER:PASSWORD@cluster0.xxxxx.mongodb.net/school_safety`

## 3. Render (API + web app)
1. https://render.com -> **New + -> Blueprint** -> select your repo. Render reads `render.yaml` and proposes two services.
2. Fill in the prompted values:
   - `MONGO_URI`: the Atlas string from step 2.
   - `LLM_API_KEY`: your Groq key (optional; leave empty and the AI pages show "switched off").
   - `CLIENT_ORIGIN`, `PUBLIC_APP_URL`, `VITE_API_URL`: put any placeholder for now (you only learn the real URLs after the first deploy).
3. Click **Apply**. When both are live, note the two addresses, e.g.
   - API: `https://school-safety-api.onrender.com`
   - Web: `https://school-safety-web.onrender.com`
4. Set the real values (Render -> service -> **Environment**), then let each service redeploy:
   - API service: `CLIENT_ORIGIN` = web URL and `PUBLIC_APP_URL` = web URL (no trailing slash, exact match).
   - Web service: `VITE_API_URL` = API URL + `/api`, e.g. `https://school-safety-api.onrender.com/api`.
   The web app bakes `VITE_API_URL` in at build time, so after changing it use **Manual Deploy -> Clear build cache & deploy**.

## 4. Create the first admin (do NOT run `npm run seed` in production)
`seed` creates demo accounts with public passwords and wipes the database. Instead, from your own computer:
```bash
cd server
# temporarily put the Atlas string in server/.env as MONGO_URI, then:
npm run check:db
npm run create-admin -- you@example.com "AStrongPassword123" "Your Name"
```
Then sign in on the web app, add your schools on **Schools**, and create staff and technician accounts on **Users**.

## 5. Check it works
- Open `https://<api>/api/health`: expect `"db":"connected"` (and `"ai":{"enabled":true,...}` if you set the AI key).
- Open the web URL, sign in, and open `/report` to test the public form.
- If you set an AI key, run `npm run check:ai` locally once, then open **AI insights** in the app.

## 6. Before printing QR labels
`PUBLIC_APP_URL` is baked into every printed QR code. Make sure it is your final web address (custom domain included) first. If the domain changes later, regenerate and reprint the labels.

## Troubleshooting
| Symptom | Fix |
|---|---|
| Login says "Cannot reach the server" | `VITE_API_URL` wrong, or you didn't redeploy the web app after changing it. It must end in `/api`. |
| Browser console shows a CORS error | `CLIENT_ORIGIN` must equal the web URL exactly (https, no trailing slash). Several URLs can be comma-separated. |
| API fails to start, mentions Mongo | Atlas Network Access not `0.0.0.0/0`, wrong password, or missing `/school_safety` in the URI. |
| First request after a while takes ~30-60 s | Normal on Render's free plan (the API sleeps when idle). A paid plan removes this. |
| Refreshing `/issues` shows "Not Found" | The rewrite rule is missing (it's in `render.yaml`, `frontend/public/_redirects` and `frontend/vercel.json`). |
| Photos fill the database | Photos live in Atlas (free quota 512 MB). Watch usage in the Atlas dashboard. |

## Alternative: web app on Vercel or Netlify
Keep the API on Render. Import the repo, set the root directory to `frontend`, build command `npm run build`, output `dist`, and add `VITE_API_URL`. SPA rewrites are already included (`vercel.json`, `_redirects`). Use that site's URL for `CLIENT_ORIGIN` and `PUBLIC_APP_URL` on the API.
