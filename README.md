# DeployTrack

DeployTrack connects a software release to the incidents that follow it. A developer can look up a version, check which service it affected, record a rollback and follow the investigation through resolution.

The app records deployment events manually. It does not execute infrastructure changes. Each account has its own workspace.

![DeployTrack dashboard with deployment trend, service health, latest releases and open incidents](docs/screenshots/Overview.png)

[Mobile view](docs/screenshots/Mobile.png) · [Five Code0 activities](docs/CODE0_USAGE.md) · [Automated tests](server/tests)

## Run locally

Use Node.js 24 with npm, Git and a running local MongoDB Community Server on port 27017. Start in a terminal with ports 5000 and 5173 available.

```sh
git clone https://github.com/aryan0726/mern-assignment.git
cd mern-assignment
npm run setup
npm run seed
npm run dev
```

Setup installs the locked dependencies in both directories and creates `server/.env` with a random JWT secret if the file is absent. See [the environment template](server/.env.example) for the MongoDB URI, port and client origin. Keep the generated file private.

Open [localhost:5173](http://localhost:5173). Sign in with the local demo account `demo@deploytrack.dev` and password `DemoPass123!`, or register your own account.

**Seeding is optional.** It populates six services, 60 deployments and 15 incidents. Running it again replaces that demo account’s records. On subsequent launches, run only `npm run dev`. Stop with Ctrl+C. In PowerShell, use `npm.cmd` if script execution is restricted.

## Try the incident workflow

1. On Overview, open a degraded service and select an unresolved incident. Look at the linked deployment to see its version and environment.
2. Add an investigation note and save a root cause. Resolve the incident with a summary of at least five characters.
3. Return to Overview. The service becomes healthy when its last unresolved incident is resolved. Check Activity for the resolution event.
4. Open a successful or failed deployment with an earlier successful version in the same environment. Record a rollback. Find the new pending deployment and follow its link back to the original.

Use Ctrl+K to search. Analytics supports rolling windows of 7, 30 and 90 days. The overview chart is cumulative, while Analytics shows daily counts in UTC.

## Architecture

React 18, Vite and Tailwind CSS handle the interface. TanStack Query manages API data, Axios sends requests and Recharts renders metrics. Node.js and Express expose a REST API backed by MongoDB through Mongoose.

```mermaid
flowchart TD
  A["React form"] --> B["Axios and Vite proxy"]
  B --> C["Express /api/v1"]
  C --> D["Cookie authentication and validation"]
  D --> E["Resource routes"]
  E --> F["Deployment and incident rules"]
  E --> G["Analytics aggregations"]
  F --> H[("MongoDB")]
  G --> H
  F --> I["Activity log"]
  I --> H
```

- **Identity and ownership.** Passwords are hashed with bcrypt. A signed JWT in an HTTP-only cookie supplies the user ID for protected queries. Mutations require the custom header `X-Requested-With: DeployTrack`.
- **Deployment consistency.** A pending deployment can start or be cancelled. Once in progress, it can succeed or fail. The update matches the previous status and owner. A conflicting terminal request receives HTTP 409. See [changeStatus](server/src/services/deployment.js).
- **Incident integrity.** Each incident belongs to a service. An optional deployment link must match that service and account. Notes and status changes appear in the timeline.
- **Health.** An unresolved critical incident makes a service down. Other unresolved incidents make it degraded. A Map tracks the highest priority state in expected O(S + U) time for S active services and U unresolved incidents.
- **Metrics.** Success rate uses successful deployments divided by successful plus failed deployments. Mean time to resolve uses incidents resolved in the selected window. Missing averages and undefined success rates return null. Health and open incident counts reflect current conditions. Archived services are excluded from overview metrics.

## Verification

From the project root, run the full backend suite with a local disposable MongoDB instance. Database suites create and remove temporary databases. Do not supply a production URI.

**Windows PowerShell**

```powershell
$env:TEST_MONGODB_URI="mongodb://127.0.0.1:27017"
npm.cmd test
npm.cmd run build
```

**macOS or Linux**

```sh
TEST_MONGODB_URI=mongodb://127.0.0.1:27017 npm test
npm run build
```

The last local run passed all **38 backend tests**. Without `TEST_MONGODB_URI`, 11 tests run and 27 database tests are skipped. The build command produces the frontend bundle in `client/dist`.

| Suite | Tests | Focus |
| --- | ---: | --- |
| [API](server/tests/api.test.js) | 11 | Request guards and allowed transitions |
| [Database](server/tests/db.test.js) | 5 | Ownership, rollback, incident resolution, archives and editing |
| [Additional workflows](server/tests/coverage.test.js) | 9 | Authentication, invalid links and date windows |
| [Analytics](server/tests/analytics.test.js) | 7 | Service health, priority and isolation |
| [Concurrency](server/tests/concurrency.test.js) | 6 | Conflicts, persisted state, timing and activity records |

## AI-assisted development

I used Claude to build the initial MERN implementation and feature patches, ChatGPT to integrate changes, redesign the UI and correct test implementations, and the Code0 VS Code extension to explore the codebase, review analytics, optimize service health and design tests. I ran the backend suite locally with MongoDB. [My Code0 notes](docs/CODE0_USAGE.md) describe the recommendations, corrections and verification for each activity.

## Known limitations

- Activity logging happens after a successful resource write. The two writes do not share a transaction.
- Some detail views and rollback selectors show only the latest 100 matching records. Service health is calculated separately across all unresolved incidents for active services.
- The automated suite covers the backend. Browser checks are separate. The local setup uses Vite’s development proxy and includes no hosted deployment.
