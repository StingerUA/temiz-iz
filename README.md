# Temiz İz — partner demonstration and pilot draft

Working name for a cleanup and partner-rewards application for Adana, Aydın and İzmir. This repository is independent of City Guide. `reference/city-guide` contains a source snapshot of `StingerUA/city-guide-istanbul` at `1a1048a649f043f5228d9102e56cf3a70ec2670c`; its Git metadata, Site identity, deployment workflow, environment example and Wrangler deployment configuration were deliberately excluded. The snapshot is reference code, not the running application.

## Current state: interactive demonstration only

- The Turkish/Russian/English interface demonstrates three-photo cleanup reports, on-device COCO-SSD object suggestions, community voting, admin moderation, partner applications, and editable voucher offers. The default example is 100 TL for 1,000 points. In this prototype the example reviewer award is one point after a matching moderator decision, and a confirmed piece is 2.5 points.
- All demonstration actions and photos stay in the current browser page's memory and are reset on refresh. There are no real accounts, shared records, partner registration, issued vouchers or persistent points in the demonstration. A public demo is available for sharing; a separate partner preview remains protected by a bearer link.
- COCO-SSD recognizes general object classes, not the act of littering or disposal. Its model is downloaded from TensorFlow's hosted location on first use. AI results are advisory and human review is required. If analysis is unavailable, the report still goes to human review with an explicit unavailable status.
- `lib/storage/google-drive.ts` is an unconnected server-only adapter. Its mock tests do not verify a real account, OAuth grant or upload. It must never be called from browser code or exposed without report-level access checks.
- The four SQL migrations have been applied to the dedicated `temiz-iz` Supabase project (`uqgeyeqoyoopikhjtgxi`). They cover half-point accounting, service-only transactional functions for voting and moderation, atomic report and photo-reference creation, recoverable one-use vouchers and user balances. All application tables are closed to direct browser access. The database is not connected to the partner demonstration.
- `supabase/functions/eco-api/` contains a server implementation draft for profiles, report photos, review, moderation, partner offers and vouchers. The current draft was deployed with verified JWTs required and a fail-closed switch; it remains disabled. Tests use simulated Auth, database and Google Drive responses and do not prove a real upload or sign-in works.
- `live/` contains an unlaunched pilot UI and an authentication-gateway draft. They require independent security review, production email and callback configuration, Google Drive authorization and real end-to-end tests before use. Browser-side AI suggestions are untrusted and cannot approve a cleanup or award points.

## Before a real pilot

1. The separate Supabase project `temiz-iz` is provisioned and its foundation migration is applied. Keep it separate from City Guide and Gooby; verify usage and costs before a pilot.
2. Finish and review authentication and authorization, real APIs, camera and metadata validation, retention and deletion, abuse protection, audit logs, participant privacy, and tests with real independent accounts. No client-supplied identity or point calculation may be trusted.
3. Set up Google Drive API access for the intended Google account, with a limited OAuth scope, a private app-controlled folder and server-held secrets. A ChatGPT Drive connection alone does not provide credentials to the deployed app. The owner's OAuth refresh token must be handled as a secret and never committed or sent to a browser. Verify uploads, access restrictions and deletion with that account.
4. Test the model on actual street images and compatible phones; classify the AI output as suggestions and keep all decisions subject to human review. Validate the licenses of any replacement model and dataset.
5. Agree voucher terms, funding and review award rates with partners. Add partner-side one-time redemption and test concurrency and retries against the live database. Local tests are not proof of production readiness.
6. Review legal and privacy requirements, including the handling of images and location data in Türkiye and any cross-border storage.
7. Before enabling the API draft, test the atomic report/photo transaction and recovery against real Google Drive and database timeouts, add abuse limits and image metadata handling, and test voucher recovery, authorization, key rotation and isolation with real independent accounts. Configure Supabase Auth SMTP and the final application's callback URL; complete a security review and real end-to-end tests.

## Local verification

```bash
node --test tests/api.test.mjs tests/atomic-report.test.mjs tests/voucher-recovery.test.mjs tests/domain.test.mjs tests/database.test.mjs tests/drive.test.mjs tests/gateway.test.mjs
node node_modules/typescript/bin/tsc --noEmit --incremental false
node /root/.codex/plugins/cache/openai-curated-remote/sites/1.1.2/scripts/build-site.mjs
```

## Shareable partner demonstration

The public demo runs as a standalone, GET-only Cloudflare Worker at `https://temiz-iz.nncdecdgc.workers.dev/`. It uses the same browser-only UI and does not connect to Supabase, Google Drive, the staging app or real accounts. It is not an authorization mechanism for the eventual production application. GitHub stores the source; the Worker is deployed separately, not automatically from a GitHub push.

To build the public Worker, run `node node_modules/vite/bin/vite.js build --config preview/vite.config.ts` followed by `node preview/build-public-worker.mjs`. The generated `preview-dist/public-worker.mjs` is ignored by Git.

`preview/` builds the same browser-only demonstration as a small standalone Cloudflare Worker. It does not connect the UI to Supabase, issue real rewards, or upload photos. It uses an unguessable bearer link to set a short-lived browser cookie; anyone with the link can share it. Never commit the token or full link. The AI model is downloaded to the user's browser on first use; if model loading fails, the interface explicitly marks AI as unavailable.

Build with `node node_modules/vite/bin/vite.js build --config preview/vite.config.ts`, then set `TEMIZ_PREVIEW_HASH` to the SHA-256 hash of the access token and run `node preview/build-worker.mjs`. The generated Worker in `preview-dist/` is ignored by Git. This preview is not an authorization mechanism for the eventual production application.

## Closed pilot staging

`live/build-worker.mjs` builds a separate bearer-gated staging Worker from the `live/` UI. This environment is for setup and verification only. Its authentication and application endpoints are deliberately hard-disabled and return `503 not_ready`; the static login screen is not a working registration service. The staging link is not the partner demo link. The intended confirmation callback, once Auth is configured and the implementation is reviewed, is `https://temiz-iz-app.nncdecdgc.workers.dev/auth/callback`. Do not commit an access token or full staging link.

Build the UI with `node node_modules/vite/bin/vite.js build --config live/vite.config.ts`, set `TEMIZ_STAGING_HASH` to the SHA-256 hash of a random staging token and `TEMIZ_SUPABASE_PUBLISHABLE_KEY` to the project's publishable key, then run `node live/build-worker.mjs`. Generated files in `live-dist/` are ignored by Git.

## AI on an owner's computer — planned, not connected

The owner would like to use an always-on personal computer for inference during the initial pilot. Choose and benchmark an appropriately licensed model after confirming the computer's operating system, CPU, RAM, GPU and available video memory. A future worker should receive bounded jobs via an authenticated outbound connection, not expose the database or accept arbitrary public inference requests. It must discard temporary photo copies, handle interruptions and leave every submission available for human review. This section records a design direction; it does not represent a working model server.

`tools/pc-ai/` contains an opt-in Windows compatibility probe using a checksummed SSD-MobileNetV1 test model and synthetic input; it has not been run on the owner's PC. `tools/drive-setup/` contains an owner-run Google OAuth setup helper for an app-created private folder; it has only been tested with simulated Google responses. Neither utility enables the live application or has been end-to-end tested on the intended accounts.
