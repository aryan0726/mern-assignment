# DeployTrack
Track deployments. Manage incidents. Ship with confidence.

Small teams often track releases and failures across chats and spreadsheets. DeployTrack keeps services, deployment records and incidents in one place. It records deployments; it does not execute them.

## Stack
React, Vite, Tailwind, TanStack Query, Recharts; Node, Express, MongoDB, Mongoose, Zod, JWT in HTTP-only cookies.

## Setup
Use Node.js 24 and MongoDB Community Server running locally on port 27017. Open this folder in VS Code. Run these commands from the folder containing both client and server.

    npm run setup
    npm run seed
    npm run dev

Setup installs dependencies and creates server/.env with a random secret. Existing settings are preserved. Seed is optional and resets the demo account records. Open http://localhost:5173 after Vite starts. For later sessions use npm run dev only. Stop with Ctrl+C and restart after backend changes. For automatic backend restarts use npm run dev:server and npm run dev:client in separate terminals instead.

Demo login (local only): `demo@deploytrack.dev` / `DemoPass123!`. Re-seeding replaces that account's data.

| Variable | Purpose |
|---|---|
| NODE_ENV, PORT | Runtime mode and API port |
| MONGODB_URI | Database connection |
| JWT_SECRET | Token signing key |
| CLIENT_ORIGIN | Allowed CORS origin |

## Architecture
```mermaid
flowchart LR
  React -->|/api/v1, cookie| Routes --> Services --> Models --> MongoDB
```
A User owns Services, Deployments, Incidents and Activities. A Deployment belongs to a Service and may reference the one it rolls back. An Incident belongs to a Service and may reference a Deployment.

## API (under /api/v1)
Mutations need the header `X-Requested-With: DeployTrack`.
- `POST /auth/register|login|logout`, `GET /auth/me`
- `GET|POST /services`, `GET|PATCH /services/:id`, `PATCH /services/:id/archive`
- `GET|POST /deployments`, `GET /deployments/:id`, `PATCH /deployments/:id/status`, `POST /deployments/:id/rollback`
- `GET|POST /incidents`, `GET|PATCH /incidents/:id`, `PATCH /incidents/:id/status`, `POST /incidents/:id/notes`
- `GET /analytics/overview?days=7|30|90`, `GET /activities`, `GET /health`

## Metrics
- Success rate: success / (success + failed)
- MTTR: average open-to-resolve time of incidents resolved in the window
- Health: unresolved critical = down; other unresolved = degraded; else healthy
- Archived services are excluded

## Testing
`npm test` runs guard and transition tests. Set `TEST_MONGODB_URI` to also run database tests.

## Decisions and limitations
- Modular monolith: enough for a small team, easy to explain.
- Status changes use conditional updates to avoid races.
- Activity logs are written after the change, without a transaction, so a crash between them can lose an entry.
- Detail pages include service edits, rollback and incident notes. Analytics and Activity are available. History lists on details are capped at 100.
- Known issues include optional fields omitted on creation and inconsistent date boundaries on the frequency chart. Frontend tests and linting are pending.

## AI-assisted development
Claude generated the original project and patches. ChatGPT merged the patches and added setup and launch scripts. Code0 usage: pending (to be completed by me).
