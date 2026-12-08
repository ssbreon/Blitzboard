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

## Product Owner Configuration

Product Owner permissions are global administrative permissions, independent of workspace roles. The built-in email whitelist contains `ssbreon@hotmail.com` (the bootstrap default) and `ssbbreon@gmail.com`. Configure additional comma-separated addresses using `PRODUCT_OWNER_EMAIL_WHITELIST` on the Function App. Email authorization requires `email_verified=true` in the validated Entra token and a matching `ENTRA_TENANT_ID`; profile data and browser-provided roles cannot grant access.

For accounts whose Entra tokens do not assert verified email, set `PRODUCT_OWNER_OBJECT_ID` to the primary account's immutable Object ID, and optionally set comma-separated `PRODUCT_OWNER_OBJECT_IDS` for additional accounts from the configured External ID tenant. Find IDs under **Microsoft Entra admin center > External tenant > Users > select user > Overview**. The singular setting replaces `ALPHA_INITIAL_OWNER_OBJECT_ID`; these are persistent grants in both dev and production, not temporary bootstrap switches. Removing an ID removes that grant on the next API request unless the account qualifies through verified email.

1. Configure the whitelist or tenant-scoped Object ID on the target Function App and restart it.
2. Sign in with an authorized account. Accounts without memberships receive a `Blitzboard Founding Team`; existing memberships are preserved. Both default accounts can be authorized independently.
3. Open **Account > Administrative Tools > Subscriptions**. Confirm workspace owners/coaches and subscription status/expiration are visible. Switch to **Invitations** to view Early Access Team invitation history separately from current memberships.
4. Confirm an ordinary Team Owner or Coach receives HTTP 403 from `/api/admin/subscriptions` and all `/api/admin/invitations` operations.
5. Invite a test participant from the **Invitations** grid toolbar. With `INVITATION_DELIVERY_MODE=resend`, confirm provider acceptance, delivery to the mailbox, recipient-matched acceptance, a separate Team workspace with an Owner membership, and denial of administration to that participant. Test resend, revoke, and manual fallback in the target environment.

New Early Access Team subscriptions have no scheduled expiration. The existing `alphaEnabled` storage flag remains readable for compatibility; new workspaces use `earlyAccessEnabled` and the `early_access` subscription source. No data migration or public bootstrap endpoint is required. Do not run `api/bootstrap_product_owner.py` against Azure; it remains restricted to local Entra testing. The local CLI defaults to `BOOTSTRAP_PRODUCT_OWNER_EMAIL`, falling back to `ssbreon@hotmail.com`.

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
