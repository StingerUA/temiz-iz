# Temiz İz — initial private prototype

Working name for a cleanup and partner-rewards application for Adana, Aydın and İzmir. This repository is independent of City Guide. `reference/city-guide` contains a source snapshot of `StingerUA/city-guide-istanbul` at `1a1048a649f043f5228d9102e56cf3a70ec2670c`; its Git metadata, Site identity, deployment workflow, environment example and Wrangler deployment configuration were deliberately excluded. The snapshot is reference code, not the running application.

## Current state: interactive demonstration only

- The Turkish/Russian/English interface demonstrates three-photo cleanup reports, on-device COCO-SSD object suggestions, community voting, admin moderation, partner applications, and editable voucher offers. The default example is 100 TL for 1,000 points. In this prototype the example reviewer award is one point after a matching moderator decision, and a confirmed piece is 2.5 points.
- All actions and photos stay in the current browser page's memory and are reset on refresh. There are no real accounts, shared records, partner registration, issued vouchers or persistent points. The private preview is for the owner, not for public users or volunteers.
- COCO-SSD recognizes general object classes, not the act of littering or disposal. Its model is downloaded from TensorFlow's hosted location on first use. AI results are advisory and human review is required. If analysis is unavailable, the report still goes to human review with an explicit unavailable status.
- `lib/storage/google-drive.ts` is an unconnected server-only adapter. Its mock tests do not verify a real account, OAuth grant or upload. It must never be called from browser code or exposed without report-level access checks.
- `supabase/migrations/20261102153647_eco_foundation.sql` has been applied to the dedicated `temiz-iz` Supabase project (`uqgeyeqoyoopikhjtgxi`). The migration stores half-points as integer units and provides service-only transactional functions for voting, moderation and voucher controls. The additional `20261102163242_atomic_report_submission.sql` migration atomically creates a report with all three photo references. All application tables are closed to direct browser access. The historical draft comment in the migration describes its original status. The database is not yet connected to the demo; verified server-side authentication, real APIs and end-to-end testing are still required before use.
- `supabase/functions/eco-api/` contains an **unpublished implementation draft** for profiles, report photos, review, moderation and partner offers. Its tests use simulated Auth, database and Google Drive responses; they do not prove that a live upload or sign-in works. It is not connected to the UI and must not be deployed as a production service in its current form.

## Before a real pilot

1. The separate Supabase project `temiz-iz` is provisioned and its foundation migration is applied. Keep it separate from City Guide and Gooby; verify usage and costs before a pilot.
2. Implement production authentication and authorization, real APIs, camera and metadata validation, retention and deletion, abuse protection, audit logs, participant privacy, and tests with real independent accounts. No client-supplied identity or point calculation may be trusted.
3. Set up Google Drive API access for the intended Google account, with a limited OAuth scope, a private app-controlled folder and server-held secrets. A ChatGPT Drive connection alone does not provide credentials to the deployed app. The owner's OAuth refresh token must be handled as a secret and never committed or sent to a browser. Verify uploads, access restrictions and deletion with that account.
4. Test the model on actual street images and compatible phones; classify the AI output as suggestions and keep all decisions subject to human review. Validate the licenses of any replacement model and dataset.
5. Agree voucher terms, funding and review award rates with partners. Add partner-side one-time redemption and test concurrency and retries against the live database. Local tests are not proof of production readiness.
6. Review legal and privacy requirements, including the handling of images and location data in Türkiye and any cross-border storage.
7. Before deploying the API draft, test the atomic report/photo transaction and recovery against real Google Drive and database timeouts, add abuse limits and image metadata handling, implement and test voucher-code recovery, and test authorization and isolation with real independent accounts. The UI and real Supabase authentication are still to be connected.

## Local verification

```bash
node --test tests/api.test.mjs tests/atomic-report.test.mjs tests/domain.test.mjs tests/database.test.mjs tests/drive.test.mjs
node node_modules/typescript/bin/tsc --noEmit --incremental false
node /root/.codex/plugins/cache/openai-curated-remote/sites/1.1.2/scripts/build-site.mjs
```

## Shareable partner demonstration

`preview/` builds the same browser-only demonstration as a small standalone Cloudflare Worker. It does not connect the UI to Supabase, issue real rewards, or upload photos. It uses an unguessable bearer link to set a short-lived browser cookie; anyone with the link can share it. Never commit the token or full link. The AI model is downloaded to the user's browser on first use; if model loading fails, the interface explicitly marks AI as unavailable.

Build with `node node_modules/vite/bin/vite.js build --config preview/vite.config.ts`, then set `TEMIZ_PREVIEW_HASH` to the SHA-256 hash of the access token and run `node preview/build-worker.mjs`. The generated Worker in `preview-dist/` is ignored by Git. This preview is not an authorization mechanism for the eventual production application.
