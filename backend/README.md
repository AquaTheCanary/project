# Project Firebase backend

This repository uses one Firebase project for the Project platform and its three products.

- Firebase project ID: `convexllc-project` (project number `82355515745`).
- Project: user profiles, workspaces and organisations.
- Project Present: `presentations` and nested `slides`.
- Project Sites: `siteProjects` and nested `pages`.
- Project Forms: `formProjects` and nested `responses`.

Cloudbase is retired from the product suite. Existing `cloudbaseFiles` metadata and `users/{uid}/cloudbase/**` storage paths remain in the rules temporarily so existing user data is not deleted or orphaned during the rebrand.

## Local setup

1. Install Node.js 20 and the Firebase CLI.
2. From the repository root run `npm install -g firebase-tools`.
3. Sign in with `firebase login`.
4. Confirm the selected project with `firebase projects:list`; the configured default is `convexllc-project`.
5. Deploy rules first: `firebase deploy --only firestore:rules,storage`.
6. Deploy Functions separately after reviewing required secrets and billing: `firebase deploy --only functions`.

The root `firebase.json` and `.firebaserc` select the existing Firebase project. The Firebase web configuration in `assets/Files/auth-config.js` and `assets/files/auth-config.js` still needs to be replaced with the Web App config from this new Firebase project. Do not reuse the previous project's API key or app ID. The API key is a public web-app identifier, not a server secret.

## Important

- Do not put Admin SDK credentials or service-account JSON in the website.
- Firestore and Storage rules are the security boundary. Keep new collections private by default.
- The current legacy collections (`rooms`, `forms`, `websites`, and related collections) are retained while the product apps migrate to the product-specific collections above.
- **Billing constraint (important):** Firebase Cloud Storage requires the Blaze plan to provision or access buckets (requirement effective February 3, 2026). Cloud Functions deployment also requires Blaze. Do not upgrade or add billing unless you explicitly choose to. On Spark, the legacy Cloudbase Storage rules can remain in this repository, but Firebase Storage uploads/downloads will not work. We can keep Cloudbase metadata in Firestore and later connect a no-Blaze object-storage provider such as Cloudflare R2 for file bytes.
- Authentication providers (Google, email/password, Microsoft if configured through OIDC) must be enabled in Firebase Console. Rules do not enable providers automatically.


## Central API service (Cloudflare Workers)

The Cloudflare Worker in `assets/files/worker.js` is the platform API gateway. The v1 handler is in `assets/files/api-v1.js` and is routed on the existing `interactive-studio.convexllc.workers.dev` Worker hostname.

### Current v1 routes

All authenticated routes require `Authorization: Bearer <Firebase ID token>`. The Worker validates the token with Firebase Identity Toolkit, then Firestore security rules authorize each database operation using that same user token.

- `GET /api/v1/health` — public API health response.
- `GET /api/v1/me` — authenticated account identity and verification state.
- `GET /api/v1/projects?type=canvas|ready|present` — list the signed-in user's shared project documents.
- `POST /api/v1/projects` — create or update one account-owned Canvas, Ready or Present project.
- `GET /api/v1/projects/{id}` — load one account-owned project.
- `DELETE /api/v1/projects/{id}` — delete one account-owned project.

The browser client in `assets/files/project-cloud.js` now uses these endpoints for shared Canvas, Ready and Present project storage. Communities public-copy operations remain on their existing Firestore collection while the rest of the product APIs are migrated.

### Worker secrets and deployment

The Worker must have `FIREBASE_API_KEY` configured as a variable and the existing Firebase project must allow the Worker origin. Admin-only endpoints still require `FIREBASE_SERVICE_ACCOUNT_JSON` as a Worker secret. Never commit service-account JSON or private keys.

Deploy the Worker from `assets/files` using Wrangler after authenticating with Cloudflare:

```sh
npx wrangler deploy
```

### Migration boundary

This is the first central API slice, not yet the complete platform backend. Sites publishing/custom-domain provisioning, Forms response workflows, Communities moderation, account settings, organisation membership and admin operations still have existing Firebase/Worker-specific paths. Migrate those behind versioned API routes before removing their legacy client-side access. Keep Firestore rules as the final data-access boundary; do not weaken rules to make an endpoint work.
