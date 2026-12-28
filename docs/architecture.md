# Blitzboard Studio — Architecture Layout Map

> End-to-end architectural reference from the browser SPA and 3D simulator bridge through the API gateway and Python backend to Cosmos DB, Blob Storage, and external identity/email providers.
>
> For an interactive browser version of this map (with clickable component inspection, data/auth flows, schema details, and environment comparison), open [`docs/architecture-map.html`](architecture-map.html).

---

## System Overview

```mermaid
flowchart TD
    subgraph FE["1. Frontend Tier - Azure Static Web Apps (React 19 + Vite)"]
        Shell["App Shell & Navigation (frontend/src/App.jsx)"]
        Designer["SVG Play Designer (frontend/src/components/PlayDesigner.jsx)"]
        Planning["Game Plans, Schedule & Print (GamePlanWorkspace, TeamSchedule, PrintPreviewDialog)"]
        AccountUI["Account, Team & Admin UI (frontend/src/components/account/)"]
        SimHost["3D Simulator Iframe (SimulatorViewer.jsx -> /simulator/index.html)"]
    end

    subgraph MID["2. Middle Tier - Client SDK, Auth Broker & API Gateway"]
        ApiClient["API Client & List Cache (frontend/src/api/client.js, breadcrumbCache.js)"]
        MSAL["MSAL PKCE Auth (frontend/src/api/entra.js)"]
        Gateway["HTTP Ingress & CORS (api/function_app.py)"]
        AuthZ["JWT Verify, RBAC, Rate Limit & Locks (api/authentication.py, api/accounts.py)"]
    end

    subgraph BE["3. Backend Tier - Azure Functions Python v2"]
        PlaySvc["Playbooks, Groupings, Plays & Slides"]
        PlanSvc["Game Plans, Scout Plays, Schedule, Search & Exports"]
        AccSvc["Accounts, Quotas, Encrypted Outbox & Admin"]
        LogoSvc["Team Logo Processor (api/team_logos.py / Pillow)"]
    end

    subgraph DB["4. Database, Storage & External Services"]
        Cosmos[("Azure Cosmos DB NoSQL - blitzboard-studio / playboard")]
        Blob[("Azure Blob Storage - team-logos")]
        Entra["Microsoft Entra External ID (*.ciamlogin.com)"]
        Resend["Resend Email API & Data/default-suggestion-lists.json"]
    end

    Shell --> ApiClient
    Designer --> ApiClient
    Planning --> ApiClient
    AccountUI --> ApiClient
    Designer -. "window.postMessage JSON" .-> SimHost

    Shell --> MSAL
    MSAL -- "OIDC PKCE" --> Entra
    ApiClient -- "HTTPS JSON/Binary + Bearer JWT + X-Workspace-Id" --> Gateway
    Gateway --> AuthZ
    AuthZ -- "JWKS / RS256" --> Entra

    AuthZ --> PlaySvc
    AuthZ --> PlanSvc
    AuthZ --> AccSvc
    AuthZ --> LogoSvc

    PlaySvc --> Cosmos
    PlanSvc --> Cosmos
    AccSvc --> Cosmos
    LogoSvc --> Blob
    AccSvc --> Resend
```

---

## Tier-by-Tier Breakdown

### 1. Frontend Tier (Azure Static Web Apps)

- **Runtime & Build**: React 19, Vite 8, `lucide-react`, `@azure/msal-browser` (`frontend/package.json`, `frontend/vite.config.js`).
- **Edge & Security Headers**: Configured in `frontend/public/staticwebapp.config.json` with strict CSP (`default-src 'self'`, `script-src 'self'`, `frame-ancestors 'none'`). Local Vite dev server (`:5173`) proxies `/api/*` to `http://127.0.0.1:7071`.
- **Entry & Shell**: `frontend/src/main.jsx` initializes draggable dialogs and `initializeAuthentication()` before mounting `App` (`frontend/src/App.jsx`), which manages auth gating, `StartupPage`, `TeamInvitationDialog`, `WorkspaceApp`, `ResponsiveBreadcrumbs`, `GlobalSearch`, and unsaved-changes leave guards.
- **Play Designer Engine**: `PlayDesigner.jsx` + `components/play-designer/` (`usePlayDesignerDraft.js`, `usePlayDesignerSlides.js`, `playDesignerDraftReducer.js`) with field presets (`11v11`, `7v7`, `4v4_flag`), High School/NCAA/NFL hash orientations (`utils/formations.js`, `utils/playGeometry.js`), themes (`utils/themes.js`), and up to 3 adjustment slides per play.
- **Game Planning, Schedule & Export**: `GamePlanWorkspace.jsx`, `TeamSchedule.jsx`, `PracticeSheet.jsx`, `PracticeScriptPlayGrid.jsx`, `PlaybookSlideshow.jsx`, `PrintPreviewDialog.jsx`.
- **3D Unity WebGL Simulator Bridge**: `SimulatorViewer.jsx` embeds `/simulator/index.html` (served with `wasm-unsafe-eval` CSP and `.gz` asset headers in `staticwebapp.config.json`) and exchanges JSON state via `window.postMessage` (`utils/simulatorContract.js`).
- **Account & Administration UI**: `components/account/` (`AccountView.jsx`, `ProfileView.jsx`, `SettingsView.jsx`, `TeamView.jsx`, `BillingView.jsx`, `AdministrativeToolsDialog.jsx`).

### 2. Middle Tier (Client SDK, Cache, Auth Broker & API Gateway)

- **Browser API Client (`frontend/src/api/client.js`)**: `createApi()` attaches `Bearer` tokens (or `X-Dev-User` / `X-Dev-Auth-Secret` in local dev mode) and `X-Workspace-Id`, handles binary logo uploads/downloads, and retries `GET` requests on `409 WORKSPACE_BUSY` with exponential backoff + jitter (`100ms`–`4000ms`).
- **Workspace List Cache (`frontend/src/utils/breadcrumbCache.js`)**: `createBreadcrumbCache()` deduplicates in-flight reads, rejects stale reads when mutations overlap, and patches cached rows, counts, and adjustment titles optimistically on `POST`/`PATCH`/`DELETE`.
- **Browser Auth Broker (`frontend/src/api/entra.js`)**: Validates External ID authority (`*.ciamlogin.com`), tenant ID, client ID, and `api://` scope + `email`, running MSAL PKCE `loginRedirect`, `acquireTokenSilent`, and `logoutRedirect`.
- **API Gateway & Middleware (`api/function_app.py`, `api/authentication.py`)**:
  - Catch-all HTTP route `@app.route(route="{*path}", methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"])` with `AuthLevel.ANONYMOUS`.
  - `cors_response`: Allowlist CORS via `CORS_ALLOWED_ORIGINS` (or local dev wildcard) and structured exception logging with `diagnosticId`.
  - `EntraAuthenticator`: Validates RS256 JWTs against tenant OIDC metadata & JWKS, enforces `iss`, `aud`, `tid`, `oid`, `ver == "2.0"`, `azp`, and `scp`, and maps identities to `entra-<sha256(issuer, tenantId, objectId)>`.
  - **Rate Limiting & Distributed Locks**: `check_search_rate()` caps search at 60 requests per 60s window; `storage.guard(scope)` combines `threading.RLock` with Cosmos DB lease documents (`operations` partition).

### 3. Backend Tier (Azure Functions Python v2 Domain Services)

- **Playbooks, Groupings, Plays & Slides (`api/function_app.py`)**:
  - Routes under `/api/playbooks/**` supporting summary projections, contiguous `page` renumbering, sibling reordering, recursive `delete_tree`, and optimistic concurrency (`_etag` required on `plays` / `scoutPlays` updates -> `428 ETAG_REQUIRED` / `412 RECORD_CHANGED`).
- **Game Plans, Schedule, Search & Exports (`api/function_app.py`)**:
  - Routes under `/api/game-plans/**`, `/api/schedule-events/**`, `/api/search` (limit 100 across `gamePlans`, `playbooks`, `plays`, `scoutPlays`), and `/api/exports/**`.
  - Enforces Practice-to-GamePlan and Script/Install-to-Practice referential integrity and past-game score format validation (`W|L|T HH-LL`).
  - Game Plans may explicitly link multiple Installs through `installPlaybookIds`; when absent, install membership is inferred from legacy game and practice links. Unlinking a game does not modify practice links.
- **Accounts, RBAC, Quotas & Invitations (`api/accounts.py`, `api/bootstrap_product_owner.py`)**:
  - `owner` and `coach` roles (`ROLE_PERMISSIONS`), subscription edit/read/18-month retention gates, and last-Owner transfer protection (`/api/workspace/ownership/transfer`).
  - Usage quota tracking (`workspaceUsage` ledger) and seat limit (`TEAM_SEAT_LIMIT = 20`).
  - Fernet-encrypted invitation `outbox` (`EMAIL_OUTBOX_KEY`), 6-digit HMAC-SHA256 verification challenges (`invitationChallenges`), 1-hour Owner manual fallback links, and Product Owner `/api/admin/**` routes.
- **Team Logo Media Service (`api/team_logos.py`)**:
  - `/api/workspace/logo` (`GET`, `POST`, `DELETE`) validates PNG/JPEG/WebP up to 2 MB and 4096×4096px via Pillow, rejects animated images, applies EXIF orientation, and thumbnails to `<= 2048px`.

### 4. Database, Storage & External Services

- **Azure Cosmos DB for NoSQL** (`blitzboard-studio` database, `playboard` container, partition key `/partitionKey`):
  - **Content entities** (`partitionKey = entityType`): `playbooks`, `playGroupings`, `plays`, `slides`, `gamePlans`, `scoutPlays`, `scheduleEvents`, `exports`.
  - **Account & security entities** (`partitionKey = entityType`): `profiles`, `workspaces`, `memberships`, `invitations`, `outbox`, `invitationChallenges`, `searchRateLimits`.
  - **Control partitions**: `workspaceUsage` (`partitionKey = workspaceId`), `operations` (`partitionKey = lock scope`).
  - Schema evolution tracked in `api/migrations/001-storage-schema.json` through `013-membership-dates.json`.
  - Production authenticates keylessly via `DefaultAzureCredential` (data-plane RBAC); local dev uses the Cosmos DB Linux vnext emulator (`docker-compose.yml`) or in-memory fallback.
- **Azure Blob Storage (`team-logos` container)**:
  - Stores `{workspace_id}/logo` blobs; backed by Azurite (`:10000`) locally and Azure Blob Storage via `DefaultAzureCredential` in Azure.
- **External Providers & Seed Data**:
  - **Microsoft Entra External ID** (`*.ciamlogin.com`) for OIDC authentication.
  - **Resend** (`resend` SDK) for transactional invitation and verification emails (`INVITATION_DELIVERY_MODE=resend`).
  - **`Data/default-suggestion-lists.json`** for default coaching suggestion dropdowns.

---

## Key Request & Auth Flows

1. **Entra Sign-In & Workspace Gate**: `entra.js` (MSAL PKCE) → `/api/me` → `authentication.py` (JWKS RS256 verify + `entra-sha256` ID) → `accounts.ensure_user()` & `select_workspace()` (Early Access membership required).
2. **Play Save & Optimistic Concurrency**: `PlayDesigner.jsx` → `client.js` (`PATCH /playbooks/{bookId}/plays/{playId}` with `_etag` & `X-Workspace-Id`) → `storage.guard(workspaceId)` → Cosmos `replace_item(IfNotModified)` → `breadcrumbCache.apply()`.
3. **Team Invitation & Delivery**: Owner/Product Owner posts invite → SHA-256 `tokenHash` in `invitations` + Fernet-encrypted URL in `outbox` → Resend email (or 1-hr manual fallback / local capture) → recipient email match (+ 6-digit HMAC code when required) → `memberships` created & `outbox` purged.
4. **Team Logo Upload**: `client.js` raw binary `POST /api/workspace/logo` → Owner RBAC check → `team_logos.validate_logo()` (Pillow) → Blob upload to `team-logos/{workspaceId}/logo`.

---

## Deployment Topology

| Layer | Local Development (`docker-compose.yml` + dev servers) | Azure Cloud (`.github/workflows/deploy.yml`, East US 2) |
| --- | --- | --- |
| **Frontend** | Vite dev server (`:5173`, proxies `/api` → `:7071`) | Azure Static Web Apps (`frontend/dist`, Porkbun DNS: `app.` / `dev.blitzboardstudio.com`) |
| **API / Backend** | Azure Functions Core Tools (`:7071`, Python 3.11) | Azure Functions Linux Flex Consumption (`api.zip`, health check `/api/health`) |
| **Database** | Cosmos DB Linux vnext emulator (`:8081`/`:8080`) or in-memory | Azure Cosmos DB for NoSQL Serverless (`DefaultAzureCredential` RBAC) |
| **Blob Storage** | Azurite (`:10000`–`:10002`, `./.azurite`) | Azure Storage Account (`DefaultAzureCredential` RBAC) |
| **Auth / Email** | Entra or `AUTH_MODE=development`; `capture` invite mode | Microsoft Entra External ID + Resend (`INVITATION_DELIVERY_MODE=resend`) |
