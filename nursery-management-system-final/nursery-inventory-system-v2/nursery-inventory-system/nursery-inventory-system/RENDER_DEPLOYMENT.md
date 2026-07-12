# Render Deployment Guide — Rosemary Nursery Management System

This guide explains how to deploy the application to [Render](https://render.com) as a single web service backed by a managed PostgreSQL database.

---

## Architecture in Production

In production the Express API server serves **both** the compiled React frontend **and** all `/api/*` routes from a single process. This means:

- One Render **Web Service** (Node.js)
- One Render **PostgreSQL** database
- No separate static host needed
- All cookies are same-origin — no CORS complexity

```
Browser → https://your-app.onrender.com
              ├── /api/*        → Express routes (auth, plants, production, …)
              └── /*            → React SPA (index.html + static assets)
```

---

## Quick Deploy (Render Blueprint)

A `render.yaml` Blueprint file is included at the repository root. It provisions the web service and database automatically.

1. Push your code to GitHub (repository: `aobayda40/nursery-management-system-final-v2`).
2. In the Render dashboard click **New → Blueprint**.
3. Connect the GitHub repository and select the `main` branch.
4. Render reads `render.yaml` and shows a preview of the services to create.
5. Review the environment variables (especially `ADMIN_PASSWORD`) then click **Apply**.
6. Wait for the build (~3–5 min) and deployment to complete.
7. Open the service URL, log in with the admin credentials, and **change the password immediately**.

---

## Manual Deploy (step-by-step)

### 1. Create the PostgreSQL database

| Setting | Value |
|---|---|
| Name | `rosemary-nursery-db` |
| Database name | `rosemary_nursery` |
| Plan | **Free** (dev) / **Starter** (production) |

Copy the **Internal Connection String** — you will use it as `DATABASE_URL`.

> ⚠️ The free PostgreSQL plan is deleted after **90 days** of inactivity. Use a paid plan for production.

### 2. Create the Web Service

| Setting | Value |
|---|---|
| **Name** | `rosemary-nursery` |
| **Repository** | `aobayda40/nursery-management-system-final-v2` |
| **Root Directory** | `nursery-management-system-final/nursery-inventory-system-v2/nursery-inventory-system/nursery-inventory-system` |
| **Runtime** | Node |
| **Build Command** | `pnpm install --frozen-lockfile && pnpm run render:build` |
| **Start Command** | `pnpm run render:start` |
| **Health Check Path** | `/api/healthz` |
| **Node version** | `20` |

### 3. Set environment variables

Set these in the Render dashboard under **Environment → Environment Variables**:

| Variable | Required | Description |
|---|---|---|
| `NODE_ENV` | ✅ | Must be `production` |
| `DATABASE_URL` | ✅ | PostgreSQL connection string (paste Internal Connection String from step 1) |
| `SESSION_SECRET` | ✅ | Long random string for JWT signing — generate with `openssl rand -base64 48` |
| `ADMIN_EMAIL` | Optional | Admin account email (default: `admin@rosemary.local`) |
| `ADMIN_PASSWORD` | Optional | Admin account password (default: `Admin@123456` — **change this**) |
| `LOG_LEVEL` | Optional | Logging level: `trace`, `debug`, `info` (default), `warn`, `error` |

> **`PORT` is set automatically by Render** — do not add it manually.

> **`FRONTEND_URL` is not needed** for this single-service deployment.

---

## What Happens at Build Time

The build command (`pnpm install --frozen-lockfile && pnpm run render:build`) runs these steps in order:

1. `pnpm install --frozen-lockfile` — install all workspace dependencies
2. `pnpm --filter @workspace/rosemary-nursery run build` — compile React frontend to `artifacts/rosemary-nursery/dist/public/`
3. `pnpm --filter @workspace/api-server run prod:build`:
   - `prisma generate` — generate the Prisma client from the schema
   - `node ./build.mjs` — bundle the Express server to `artifacts/api-server/dist/index.mjs`

## What Happens at Start Time

The start command (`pnpm run render:start`) runs:

1. `prisma db push` — apply the schema to the PostgreSQL database (safe to run repeatedly; idempotent)
2. `seed:admin` — create the admin user if it does not already exist (idempotent)
3. `node --enable-source-maps ./dist/index.mjs` — start the Express server

---

## Build Commands Reference

| Script | Where | Purpose |
|---|---|---|
| `pnpm run render:build` | workspace root | Full production build (frontend + backend) |
| `pnpm run render:start` | workspace root | Production start (migrate + seed + server) |
| `pnpm run typecheck` | workspace root | TypeScript check for all packages |
| `pnpm run build` | workspace root | Full build with typecheck (for CI) |

---

## Database Setup

### Schema management

The application uses **Prisma** with `prisma db push`. There is no migration history — the schema is pushed directly to the database on every start.

- For development: `prisma db push` (current approach)
- For production with migration history: generate migration files with `prisma migrate dev`, then use `prisma migrate deploy` in the start command

### Schema location

```
artifacts/api-server/prisma/schema.prisma
```

### Adding schema changes

1. Edit `schema.prisma`
2. Run `pnpm --filter @workspace/api-server run prisma:push` locally to test
3. Deploy — `render:start` will push the updated schema automatically

---

## Security Checklist

- [x] `SESSION_SECRET` is a required env var — server refuses to start without it
- [x] JWT cookies are `httpOnly: true` and `secure: true` in production
- [x] `sameSite: "lax"` protects against CSRF for same-origin requests
- [x] CORS allows only known origins; requests with no `Origin` header (same-origin) are always permitted
- [x] No secrets are committed — `.env*` is in `.gitignore`
- [x] Passwords are hashed with bcrypt (cost factor 12)
- [x] All sensitive fields are redacted from request logs
- [x] `NODE_ENV=production` enables `secure` cookies and JSON-only logging

**After first login:** change the admin password immediately via the **Users** module.

---

## Performance Notes

The esbuild bundle for the API server is ~1.9 MB. This is large because several heavy dependencies (`pdfkit`, `exceljs`) are externalized (not bundled) and must be resolved at runtime. These are correctly listed as `dependencies` in `package.json` and will be installed on Render.

Render free-tier web services **spin down after 15 minutes of inactivity**, causing a cold-start delay (~30 seconds) on the next request. Upgrade to a paid instance type (`starter`) to keep the service always active.

---

## Troubleshooting

### Build fails: `Cannot find module '@prisma/client'`

`prisma generate` must run before the esbuild step. The `prod:build` script already chains these. If you see this error, ensure you are using `pnpm run render:build` as the build command (not the raw `build` script).

### Start fails: `SESSION_SECRET env var is required`

Add `SESSION_SECRET` to the Render environment variables. Generate a value with:
```bash
openssl rand -base64 48
```

### Start fails: `PORT environment variable is required`

Render injects `PORT` automatically. This error means the service is not starting via the Render web service runner. Confirm the service type is **Web Service** (not Background Worker).

### Login redirects back to `/login` immediately

The JWT cookie requires `NODE_ENV=production` to set `secure: true`. Confirm this variable is set. Also confirm `DATABASE_URL` is correct — a failed database connection prevents authentication.

### API returns 404 for all routes in production

Confirm `NODE_ENV=production` is set. Without it, the Express server does not serve the frontend static files, and the React app is never delivered to the browser.

### Database schema errors after deploy

Run `prisma db push` manually via Render's shell:
```bash
pnpm --filter @workspace/api-server run prisma:push
```

### Static assets return 404

The frontend build must complete successfully before the server starts. Check the build logs for Vite errors. The compiled files should be at:
```
artifacts/rosemary-nursery/dist/public/
```

---

## Environment Variables Summary

```bash
# Required
NODE_ENV=production
DATABASE_URL=postgresql://user:password@host:5432/rosemary_nursery
SESSION_SECRET=<generate with: openssl rand -base64 48>

# Optional
ADMIN_EMAIL=admin@rosemary.local
ADMIN_PASSWORD=Admin@123456        # change immediately after first login
LOG_LEVEL=info
```
