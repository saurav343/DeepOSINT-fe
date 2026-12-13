# Frontend V1.0 test report

## Phase 4.FE.1 verification

- `npm run typecheck` passed with strict TypeScript.
- `npm run lint` passed.
- `npm run build` passed. Vite reports a non-fatal module-level directive warning from `react-compiler-runtime`.
- `npm run contract:check` passed against the committed OpenAPI snapshot and generated client.
- Offline Playwright suite passed: 7 tests. Coverage includes route and responsive smoke checks, local nested extraction validation, browser workflow selector restrictions and draft review, graph branch collapse and evidence, event reconciliation, SSE framing and axe checks. The offline gateway-unavailable requests log expected connection-refused proxy messages.

## Previously recorded integration evidence

The Phase 4.FE live report recorded 7 gateway browser cases passing and an isolated Docker Compose smoke completing a real crawl, session expiration and durable-result check after gateway restart. Those historical results apply to the prior integration run. Phase 4.FE.1 adds local-only UI and did not repeat the live gateway or Docker smoke.

The stored gateway contract remains v1.0.0 with 27 paths and SHA-256 `c06ec9129b77ee731947185094a5e7072910070dfd641f6cd89e9e7fb3cb56ef`. Workflow and extraction drafts are not sent to this contract. Future live adapter checks and manual screen-reader/browser-device review remain required as listed in `KNOWN_LIMITATIONS.md`.
