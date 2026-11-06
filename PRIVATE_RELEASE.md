# TEMİZ private working release

Source baseline: `StingerUA/temiz-iz`, main commit `3506179f8f2b8033669a3049a2fbf1e91c06af07`.
The existing Sites project and its owner-only audience are preserved.

The private deployment now builds `live/entry.tsx`, rather than the older demonstration application. Its Worker uses the existing cookie authentication gateway and the active Supabase eco-api and eco-public functions. Groups, invitations, shared accounting, owner-authorized exchanges, product photos, vouchers, referrals, profiles, settings, maps and the latest branding are retained from the source baseline.

Additional changes: shared wallet visibility in the marketplace, localized voucher statuses and purchase errors, unavailable-stock controls, and cryptographically random request IDs on local HTTP previews.

Verification: 55 API and transactional database checks passed, including cleanup approval to shared credit to owner exchange to partner redemption, retries, insufficient funds and forbidden member spending. Three additional deployment and request-ID checks passed. Browser checks with isolated fixtures covered group creation, membership display, shared balance, personal and group purchases, stock and balance refresh, voucher display and product search. Guest navigation and sign-in gating were also checked. Live read-only API requests returned the product catalog, map and Google provider status; unauthenticated private requests returned 401. No real user points were spent for QA.

Build: `npm run build` creates `dist/server/index.js` and `dist/.openai/hosting.json`. Set `TEMIZ_SUPABASE_PUBLISHABLE_KEY` in the Sites runtime. The separate Cloudflare pilot build remains available through `live/build-worker.mjs`.

Local browser fixtures require the explicit `TEMIZ_QA_FIXTURES=true` development environment flag. They are used only by Vite's development middleware and are absent from the published Worker.

## Community update

Adds voluntary weekly/monthly worldwide and Türkiye leaderboard views based on verified cleanup and review credits; the current registration form supports Türkiye provinces. Visibility defaults to private. It adds daily missions, current and all-time streak achievements, four activity levels, shareable score/streak/badge graphics, impact reports, and interactive WebGL tree and world illustrations. The five Turkish impact labels remain quoted; only the verified item count is currently available, because weight, recycling, trees, carbon and water measurements are not collected or validated yet.

The `eco-insights` Edge Function uses server-verified account identity. New database functions are invoker-only and executable only by `service_role`; the AI quota is capped at 10 per user and 100 per day. The separate `temiz-iz-ai-helper` Worker is created but its network endpoint remains disabled. Both AI chat and generative artwork remain visibly disabled until the Worker endpoint is expressly authorized and `TEMIZ_AI_ENABLED=true` is configured in the Site runtime. The base share-card download and WhatsApp text are usable without AI.

WebGL was unavailable in the managed test browser; a static fallback was verified there, and the 3D rendering needs a browser with WebGL for visual verification. Browser scenarios used isolated fixtures; real account balances were not touched.

## Guest demonstration

Visitors can browse all ordinary sections without signing into TEMİZ. A prominent localized banner identifies names, points, rankings, group, marketplace, map markers and impact metrics as fictional. The profile is generated in memory once per page session and stays consistent between sections. No demo values are sent to the database or counted toward a real balance; data-changing actions and sharing require account sign-in. Administrative tools remain protected. After sign-in, the actual account's existing reports, group, balances and offers replace the demo. `TEMIZ_QA_FIXTURES=guest` enables isolated Vite-only guest fixtures for local testing.
