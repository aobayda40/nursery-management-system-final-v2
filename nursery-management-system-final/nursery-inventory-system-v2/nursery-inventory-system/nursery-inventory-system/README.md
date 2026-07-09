# Rosemary Nursery — Inventory & Production Management System

A full-stack web application for managing a nursery's plant production cycle, material inventory, operational projects, and reporting. Built as a monorepo with a React frontend, Express API backend, and PostgreSQL database.

---

## Modules

| Group | Module | Description |
|---|---|---|
| **Dashboard** | Dashboard | KPI overview: stock levels, active projects, recent activity |
| **Plants** | Plant Master | Central catalogue of all plant species and varieties |
| **Plants** | Purchased Plants | Record and track plant procurement |
| **Plants** | Production | Manage propagation and growing batches |
| **Materials** | Material Master | Catalogue of consumable materials (pots, soil, fertilisers, etc.) |
| **Materials** | Material Purchases | Record material procurement |
| **Operations** | Inventory | Real-time stock levels with drill-down per plant |
| **Operations** | Projects | Operational projects and task tracking |
| **Operations** | Issue Voucher | Issue plants from inventory to projects with an audit trail |
| **System** | Reports | Exportable reports (PDF / Excel) for stock, production, purchases |
| **System** | Settings | System-wide configuration (nursery name, currency, etc.) |
| **System** | Users | User management with role-based access control |
| **System** | Audit Log | Immutable record of all data changes |

### User Roles
`Administrator` · `Manager` · `Accountant` · `InventoryController` · `NurseryStaff`

---

## Technology Stack

| Layer | Technology |
|---|---|
| Frontend | React 19, TypeScript, Vite 7, Tailwind CSS v4, shadcn/ui, TanStack Query |
| Routing | Wouter |
| Backend | Node.js, Express 5, TypeScript |
| Database ORM | Prisma 7 (schema + migrations) · Drizzle ORM (query layer) |
| Database | PostgreSQL |
| Auth | JWT (httpOnly cookie) + bcrypt |
| Logging | Pino |
| Build | esbuild (API), Vite (frontend) |
| Package manager | pnpm workspaces (monorepo) |

---

## Project Structure

```
.
├── artifacts/
│   ├── api-server/          # Express REST API
│   │   ├── prisma/          # Database schema & migrations
│   │   ├── src/
│   │   │   ├── routes/      # auth, plants, inventory, production, …
│   │   │   ├── middlewares/ # JWT auth, error handling
│   │   │   └── scripts/     # seed-admin (idempotent)
│   │   └── build.mjs        # esbuild config
│   ├── rosemary-nursery/    # React frontend (Vite)
│   │   └── src/
│   │       ├── pages/       # One file per route/module
│   │       ├── components/  # Shared UI components & layout
│   │       └── contexts/    # Auth, Settings React contexts
│   └── mockup-sandbox/      # Internal UI prototyping tool
├── lib/
│   ├── api-client-react/    # Generated type-safe API hooks
│   ├── api-spec/            # OpenAPI / route spec
│   ├── api-zod/             # Zod request/response schemas
│   └── db/                  # Drizzle schema & db client
├── scripts/                 # Workspace-level scripts
├── .env.example             # Required environment variables (template)
└── pnpm-workspace.yaml
```

---

## Prerequisites

- **Node.js** ≥ 20
- **pnpm** ≥ 9 (`npm install -g pnpm`)
- **PostgreSQL** ≥ 15 (or use the Replit managed database)

---

## Environment Setup

Copy `.env.example` and fill in real values:

```bash
cp .env.example .env
```

### Required variables

| Variable | Where used | Description |
|---|---|---|
| `DATABASE_URL` | API server | PostgreSQL connection string |
| `SESSION_SECRET` | API server | Long random string for JWT signing (`openssl rand -base64 48`) |
| `PORT` | API server / Vite dev | Port to listen on (8080 for API, 5000 for frontend dev) |
| `BASE_PATH` | Vite dev | URL base path for the frontend (typically `/`) |

### Optional variables

| Variable | Default | Description |
|---|---|---|
| `FRONTEND_URL` | — | Additional allowed origin for CORS (set to your production frontend URL) |
| `API_PORT` | `8080` | API port used by the Vite dev proxy |
| `LOG_LEVEL` | `info` | Pino log level (`trace`/`debug`/`info`/`warn`/`error`) |
| `ADMIN_EMAIL` | `admin@rosemary.local` | Email for the seeded default admin account |
| `ADMIN_PASSWORD` | *(see below)* | Password for the seeded default admin account |

> **Security note:** Set `ADMIN_EMAIL` and `ADMIN_PASSWORD` in your `.env` before first startup. The seed script is idempotent — it only runs once and skips if the account already exists. Change the admin password immediately after first login.

---

## Installation

```bash
pnpm install
```

---

## Development

Run both servers in separate terminals:

```bash
# Terminal 1 — API server (port 8080)
PORT=8080 pnpm --filter @workspace/api-server run dev

# Terminal 2 — Frontend dev server (port 5000)
PORT=5000 BASE_PATH=/ pnpm --filter @workspace/rosemary-nursery run dev
```

The `api-server dev` script automatically:
1. Generates the Prisma client
2. Pushes the schema to the database (idempotent — safe to re-run)
3. Builds the server
4. Seeds the default admin user (idempotent — skips if account exists)
5. Starts the server

---

## Production Build

```bash
# Typecheck all packages, then build all packages
pnpm run build
```

This runs:
- TypeScript typecheck across the entire monorepo
- `vite build` for the frontend → `artifacts/rosemary-nursery/dist/public/`
- `esbuild` for the API server → `artifacts/api-server/dist/`

---

## Available Scripts

### Workspace root

| Command | Description |
|---|---|
| `pnpm install` | Install all dependencies |
| `pnpm typecheck` | TypeScript check across all packages |
| `pnpm run build` | Full production build (typecheck + all packages) |

### API server (`pnpm --filter @workspace/api-server run <script>`)

| Script | Description |
|---|---|
| `dev` | Generate client → push schema → build → seed → start |
| `build` | Compile with esbuild |
| `start` | Start compiled server |
| `prisma:generate` | Regenerate Prisma client |
| `prisma:push` | Apply schema to database without a migration file |
| `prisma:migrate` | Create and apply a named migration |
| `prisma:studio` | Open Prisma Studio UI |
| `seed:admin` | Create default admin user (idempotent) |

---

## Database Migrations

The project uses Prisma for schema management:

```bash
# Apply schema changes without creating a migration file (development convenience)
pnpm --filter @workspace/api-server run prisma:push

# Create a named migration (recommended for production)
pnpm --filter @workspace/api-server run prisma:migrate
```

---

## Security Notes

- JWT tokens are stored in httpOnly cookies — not accessible to JavaScript.
- Passwords are hashed with bcrypt (cost factor 12).
- Role-based access control is enforced on both frontend routes and API endpoints.
- `SESSION_SECRET` must be a strong random value in production.
- Set `FRONTEND_URL` to your production domain to restrict CORS in production.
- Never commit `.env` files — they are listed in `.gitignore`.
