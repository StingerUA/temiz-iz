# Temiz İz — partner demonstration and pilot draft

Working name for a cleanup and partner-rewards application for Adana, Aydın and İzmir. This repository is independent of City Guide. `reference/city-guide` contains a source snapshot of `StingerUA/city-guide-istanbul` at `1a1048a649f043f5228d9102e56cf3a70ec2670c`; its Git metadata, Site identity, deployment workflow, environment example and Wrangler deployment configuration were deliberately excluded. The snapshot is reference code, not the running application.

## Current state: pilot deployed, account testing pending

- The pilot is available at https://temiz-iz-app.nncdecdgc.workers.dev/. The browser-only demonstration remains separate at https://temiz-iz.nncdecdgc.workers.dev/.
- The pilot frontend and the JWT-protected Supabase Edge Function are deployed. The function supports verified accounts, three-photo reports, community review, moderator decisions, partner applications and vouchers. Direct browser access to the application tables is revoked.
- Points are recorded server-side after an administrator approves a report: 2.5 points per approved piece, and one point for an eligible review that matches the moderator's decision. The first profile created by the verified owner account `idrisalbayrak10@gmail.com` is made a moderator; client-supplied administrator flags are ignored.
- The owner's private Google Drive folder was connected. A synthetic image was uploaded, read back and deleted through the deployed app's Drive adapter. A rolled-back live-database test verified report creation, voting restrictions, approval and points. These checks do not replace an end-to-end pilot with real accounts.
- The signup flow requires email confirmation. Supabase was configured with the pilot Site URL and callback `https://temiz-iz-app.nncdecdgc.workers.dev/auth/callback`. A test email was delivered via SMTP2GO to a project-team test address on 2026-11-04; a complete registration and confirmation with independent accounts remains to be tested.
- Google sign-in uses a same-origin, server-mediated PKCE flow. The Google provider is enabled in Supabase Auth; the complete browser sign-in still needs testing. The Google web client is separate from the desktop client used for Google Drive; while the Google consent screen is in Testing, only listed test users can sign in.
- Browser-side COCO-SSD suggestions are advisory. They cannot prove disposal, approve reports or award points. The owner's PC inference server is not connected.

## Before expanding the pilot

1. Test a complete email registration and confirmation sent to an email outside the project team. Test Google sign-in with an allowed test user and verify the redirect returns to the pilot.
2. Complete an end-to-end test with independent user and moderator accounts: register, confirm email, create profiles, upload three photos, review, approve and verify balances; then exercise partner offers and one-time redemption.
3. Monitor the Google Drive authorization. The Google OAuth app is in Testing and its refresh token may expire after seven days; plan reauthorization or complete Google's applicable production requirements.
4. Review photo retention and deletion, privacy, abuse limits and launch requirements. Validate object-model licenses and test with real cleanup photos; AI suggestions are never proof of disposal.
5. Agree actual rewards, funding and voucher terms with partners before offering redeemable rewards.

## Local verification

```bash
corepack pnpm install --frozen-lockfile
node --test tests/api.test.mjs tests/atomic-report.test.mjs tests/voucher-recovery.test.mjs tests/domain.test.mjs tests/database.test.mjs tests/drive.test.mjs tests/gateway.test.mjs tests/pilot-builder.test.mjs
python -m unittest discover -s tests -p 'drive_setup_test.py'
corepack pnpm exec vite build --config live/vite.config.ts
```

## Shareable partner demonstration

The public demo runs as a standalone, GET-only Cloudflare Worker at `https://temiz-iz.nncdecdgc.workers.dev/`. It uses the same browser-only UI and does not connect to Supabase, Google Drive, the staging app or real accounts. It is not an authorization mechanism for the eventual production application. GitHub stores the source; the Worker is deployed separately, not automatically from a GitHub push.

To build the public Worker, run `node node_modules/vite/bin/vite.js build --config preview/vite.config.ts` followed by `node preview/build-public-worker.mjs`. The generated `preview-dist/public-worker.mjs` is ignored by Git.

`preview/` builds the same browser-only demonstration as a small standalone Cloudflare Worker. It does not connect the UI to Supabase, issue real rewards, or upload photos. It uses an unguessable bearer link to set a short-lived browser cookie; anyone with the link can share it. Never commit the token or full link. The AI model is downloaded to the user's browser on first use; if model loading fails, the interface explicitly marks AI as unavailable.

Build with `node node_modules/vite/bin/vite.js build --config preview/vite.config.ts`, then set `TEMIZ_PREVIEW_HASH` to the SHA-256 hash of the access token and run `node preview/build-worker.mjs`. The generated Worker in `preview-dist/` is ignored by Git. This preview is not an authorization mechanism for the eventual production application.

## Pilot and staging builds

`live/build-worker.mjs` builds the pilot Worker. The default build remains bearer-gated staging with authentication and application endpoints disabled. Set `TEMIZ_PUBLIC_PILOT=true` and the project's publishable `TEMIZ_SUPABASE_PUBLISHABLE_KEY` to build the publicly accessible pilot frontend. Keep the Supabase service key and Google OAuth secrets on the server, never in the frontend or repository.

The deployed `eco-api` requires a verified Supabase JWT. Setting its `TEMIZ_PAUSE_PILOT=true` environment secret pauses the pilot endpoints. The production `temiz-iz-app` Worker now publishes from `main` through Cloudflare Workers Builds using `wrangler.temiz.jsonc`. The separate browser-only demo Worker is not part of this pipeline.

## AI on an owner's computer — planned, not connected

The owner would like to use an always-on personal computer for inference during the initial pilot. Choose and benchmark an appropriately licensed model after confirming the computer's operating system, CPU, RAM, GPU and available video memory. A future worker should receive bounded jobs via an authenticated outbound connection, not expose the database or accept arbitrary public inference requests. It must discard temporary photo copies, handle interruptions and leave every submission available for human review. This section records a design direction; it does not represent a working model server.

`tools/pc-ai/` contains an opt-in Windows compatibility probe using a checksummed SSD-MobileNetV1 test model and synthetic input. On the owner's PC the test completed on both CPU and DirectML; this does not establish accuracy or capacity for the eventual production model. `tools/drive-setup/` contains the owner-run Google OAuth setup helper for the private app folder. The Drive adapter has been tested on that account with a synthetic image; the owner's PC is not connected as an inference server.

## Community features and public AI

The primary app is built with `live/vite.config.ts` and `live/build-worker.mjs`. Cloudflare Workers Builds watches `main` and deploys `temiz-iz-app` after merging; GitHub pull-request CI only validates and does not publish. Public builds use the existing Supabase project, authenticated application gateway, and the `eco-insights` Edge Function. Guest browsing uses clearly labelled synthetic data; real balances and changes require authentication.

The public Worker may enable the assistant and share artwork by setting `TEMIZ_AI_ENABLED` to `true` and using a `TEMIZ_AI_HELPER` service binding pointing to the `temiz-iz-ai-helper` Worker. The helper has an `AI` binding, validates the caller's Supabase session via `eco-insights/ai-claim` and enforces daily quotas. It has no public workers.dev address. The frontend sends no user identity in artwork prompts. If the binding or flag is absent, the interface shows AI as unavailable. The separate Sites deployment has its own audience and bindings and does not automatically inherit the Cloudflare app's AI binding.

## Production Worker releases

`wrangler.temiz.jsonc` targets only `temiz-iz-app`; it keeps the pre-existing Worker compatibility date and workers.dev URL, turns off unrequested preview URLs, and binds `TEMIZ_AI_HELPER` to the private `temiz-iz-ai-helper` Worker. `TEMIZ_AI_ENABLED` is a non-secret feature flag. The Cloudflare Builds environment supplies `TEMIZ_PUBLIC_PILOT=true` and the existing Supabase *publishable* key (stored as a masked build variable); no Supabase service-role secret belongs in Git, the browser, or the public Worker. Deployments run from `main` after GitHub CI validates the bundle with a Wrangler dry run. Confirm Cloudflare deployment success, the live `TEMIZ_AI_HELPER` binding, guest navigation, and the authenticated AI flow before inviting production users. Do not confuse the separate public demo and Sites builds with this Worker.

## Education centre (Eğitim)

Ten Turkish modules with articles, activities, module tests, video slots, streaks, badges and an administration screen (Yönetim → Eğitim Yönetimi). Learner screens are in `live/education/`, the API in `supabase/functions/eco-edu/`, the rules (locks, grading, one-time points, server-clock time) in `supabase/migrations/20261218010000_education_center.sql`.

- Starter content is written in `education/*.txt`; `node education/build.mjs` regenerates `live/education/content.json`. While the database is empty an administrator sees a button in Eğitim Yönetimi that loads it once; after that, edit content in the administration screen.
- Points: 20 per article, 10 per video, 20 per module, recorded in `eco_ledger` as `education`. Each source pays once per person. They always go to the personal balance and do not count in the cleanup leaderboard.
- Videos stay drafts until an administrator adds a YouTube link or a file (up to 50 MB, stored in the private Drive folder).
- Backend release, in this order: the `20261218010000` migration, then the `eco-edu` Edge Function (JWT verification on; it reuses the existing project secrets). Until then signed-in users see the lessons with a notice that progress is not saved.
- Tests: `tests/education.test.mjs`, `tests/education-voucher.test.mjs` (every migration, lesson to redeemed voucher) and `tests/education-ui-smoke.cjs`.
