# Deployment Runbook

## Scope

GitHub Actions provides CI and manual code deployment. It deploys to already-provisioned Azure resources; it does not create resources or change DNS. Provisioning remains a separate reviewed step. Do not use production until dev validation and the recovery drills in [recovery-runbook.md](recovery-runbook.md) pass.

## Workflows

- `CI` runs on pull requests, pushes to `main`, and manual dispatch. It lints/builds/tests the frontend and runs API tests.
- `Deploy` is manually dispatched from the Actions tab. Choose `dev` for the first deployment. Choose `production` only after dev acceptance and after configuring required reviewers on the GitHub `production` environment.
- Leave `artifact_run_id` blank to build, test, deploy, and retain a release artifact. For rollback, dispatch `Deploy` for the same environment and enter the run ID of a previous successful Deploy run. The workflow rejects artifacts built for the other environment. Artifacts are retained for 90 days.

## GitHub environment configuration

Create GitHub environments named `dev` and `production`. Configure each environment independently; do not reuse dev URLs, Entra registrations, or tokens in production.

Add these environment variables:

- `API_BASE_URL`: HTTPS origin of that environment's Function App, without `/api` or a trailing path.
- `AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, `AZURE_SUBSCRIPTION_ID`: OIDC application identity and subscription for deployment.
- `AZURE_RESOURCE_GROUP`, `AZURE_FUNCTION_APP`: target Function App coordinates.
- `ENTRA_SPA_CLIENT_ID`, `ENTRA_TENANT_ID`, `ENTRA_AUTHORITY`, `ENTRA_API_SCOPE`: public SPA authentication configuration.
- `APP_PUBLIC_URL`: exact HTTPS origin of that environment's frontend, without a trailing slash.
- `RESEND_FROM_EMAIL`: sender address configured and verified in Resend.

Add these environment secrets:

- `SWA_DEPLOYMENT_TOKEN`: deployment token for that environment's Static Web App.
- `RESEND_API_KEY`: Resend API key for that environment.
- `EMAIL_OUTBOX_KEY`: valid Fernet key for that environment. Keep it stable; changing its value makes existing encrypted messages unreadable.

Store separate Resend and outbox keys in the `dev` and `production` GitHub environments. The deployment workflow writes these encrypted GitHub secret values directly to the Function App settings; it does not require Azure Key Vault. To rotate the outbox key, coordinate the change deliberately and redeploy; never replace it while encrypted messages must remain readable.

Configure a federated credential for each GitHub environment with subject `repo:<owner>/<repo>:environment:<environment-name>`. Grant the deployment identity only the required scoped roles: Website Contributor on the Function App and Storage Blob Data Contributor on its Flex deployment storage. Use the Static Web App's environment-specific deployment token for the frontend; do not create a long-lived Azure client secret.

On the `production` environment, require a reviewer before jobs can access its variables and secrets. Keep deployment concurrency enabled so two releases to the same environment cannot overlap.

## Azure app settings

Provision the Function App with the environment-specific settings before deploying code. At minimum:

- `AUTH_MODE=entra` and `APP_ENVIRONMENT=production`.
- The Entra API validation settings: tenant ID, SPA client ID, API audience, scope, authority, and issuer.
- `COSMOS_ENDPOINT`, `COSMOS_DATABASE=blitzboard-studio`, and `COSMOS_CONTAINER=playboard`; omit `COSMOS_KEY` and grant the Function App identity Cosmos DB data-plane access.
- `CORS_ALLOWED_ORIGINS` as a comma-separated exact list containing that environment's Static Web App origin and any configured custom frontend origin. Configure the Function App platform CORS list to the same origins.
- The deployment workflow sets `APP_PUBLIC_URL`, `INVITATION_DELIVERY_MODE=resend`, and `RESEND_FROM_EMAIL` from that environment's GitHub variables. It writes `RESEND_API_KEY` and `EMAIL_OUTBOX_KEY` from that environment's GitHub secrets. Use a verified Resend sending domain. Invitations default to manual delivery outside local capture when the opt-in setting is absent.
- Identity-based Functions host storage and Application Insights settings.

The API package excludes `local.settings.json`, virtual environments, and bytecode. The frontend build hardcodes Entra mode and adds only the configured API origin to its CSP. Never provide `VITE_DEV_AUTH_SECRET` or any private credential to the frontend build.

Test invitation delivery, acceptance, verification, manual fallback, and retry in each deployed environment before onboarding the Private Beta cohort. A `sent` status means Resend accepted the request, not that it reached the inbox; there is no automatic retry worker or delivery webhook. Keep each environment's outbox key stable: changing it makes existing encrypted messages unreadable.

## First cloud Private Beta Owner bootstrap

Entra sign-in creates a Blitzboard profile, but the invite-only Private Beta intentionally does not create a workspace or grant Owner access. The first operator must bootstrap one approved Team Owner before CRUD smoke tests or invitations can be used.

Do not run `api/bootstrap_alpha_owner.py` against Azure; it remains restricted to local/test use. Do not add a public bootstrap endpoint, disable tenant Security Defaults, or place a Cosmos key in the application. For the one-time dev bootstrap, use a temporary Function App setting. The existing Function App managed identity already has Cosmos Data Contributor on the dev `playboard` container.

1. Sign in to the dev app with the intended first Owner's External ID account and confirm it reaches the invite-only Early Access screen. This creates the Blitzboard profile and establishes the External ID object ID that the one-time setting will allowlist.
2. In the dev Function App **Settings → Environment variables → App settings**, add:

	- `DEPLOYMENT_ENVIRONMENT=dev`
	- `ALPHA_INITIAL_OWNER_OBJECT_ID=<the Object ID of the intended first Owner in the External ID tenant>`

	Find the user Object ID in **Microsoft Entra admin center → External tenant → Users → select the user → Overview**. Save the settings and restart the Function App. This is a temporary dev-only allowlist; do not add it to GitHub or production.
3. Sign out and sign back into the dev app. The first successful authenticated API request bootstraps the `Blitzboard Founding Team` and Owner membership, but only when the signed-in token's tenant ID and object ID match the configured tenant and allowlist, and no other approved beta workspace exists.
4. Confirm the app displays the Team and Owner role, then run synthetic CRUD/export smoke tests.
5. Immediately remove `ALPHA_INITIAL_OWNER_OBJECT_ID` from the dev Function App settings and restart the app. Keep `DEPLOYMENT_ENVIRONMENT=dev`. Record the bootstrap result and operator in the deployment notes.

The bootstrap is idempotent for the same initial Owner, matches both the configured tenant ID and signed-in user's immutable object ID, and is disabled outside a deployed app with `DEPLOYMENT_ENVIRONMENT=dev` and `AUTH_MODE=entra`. This bootstrap does not fix missing email claims; configure and verify a signed-in email claim before enabling regular invitation acceptance.

## First dev deployment

1. Provision and verify the dev Static Web App, Linux Flex Consumption Function App, Cosmos database/container, Function runtime/deployment storage, Application Insights, Entra configuration, and managed-identity role assignments.
2. Confirm continuous backup support and retention for the exact Cosmos account configuration. The API's Cosmos restore and application rollback drills must pass before production data is stored.
3. Run `CI` on the intended commit and resolve any failures.
4. Dispatch `Deploy` with target `dev` and a blank `artifact_run_id`.
5. Confirm the deployment artifact identifies the expected commit and environment, `GET <API_BASE_URL>/api/health` succeeds, Entra sign-in works, and synthetic CRUD/export smoke tests pass.
6. Record the successful Deploy run ID. Keep the corresponding artifact for rollback and complete the rollback drill before production.

## Rollback

Dispatch `Deploy` with the same environment and the previous successful Deploy run ID. This restores the exact frontend and API packages from that run, not the current source tree. Confirm the API health check and smoke tests. Do not restore Cosmos data for an application-code regression; use the separate Cosmos restore runbook only for data corruption or deletion.

The Function App must support the Flex Consumption blob-package deployment channel used by the workflow. Do not replace it with Kudu/SCM zip deployment. This workflow does not modify Cosmos schema, app settings, identity, network rules, or DNS; those changes require a separate reviewed infrastructure change.
