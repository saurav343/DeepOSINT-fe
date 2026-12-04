# Implementation and verification

Checked against the DeepOSINT v1.0.0 gateway contract. The route matrix describes the current phase.

| Page | UI | Contract | Connection | Live verification and remaining limits |
| --- | --- | --- | --- | --- |
| Home | Reference layout and session-local drafts | Health and capability APIs | Yes | Signed-in and disconnected engine states, mode switching and attachments tested. AI planning, import and discovery can be drafted locally and remain gated. |
| Manual planner | Authorized origins, seeds, provider, budgets and validation review | Jobs and capabilities | Yes | Validated and created a real HTTP crawl. The gateway rejected an origin outside the allowlist. Custom extraction and workflows require public DTO fields. |
| Conversation | Unavailable state | Awaiting service | Gated | Server history, follow-ups and streaming await the conversation service. |
| Projects | List and detail routes with unavailable states | Awaiting service | Gated | Project persistence and mutations await the project service. |
| Saved plan | Unavailable state | Awaiting service | Gated | Manual crawl planning is available at `/planner`. |
| Runs & Activity | List, actions, detail, tasks, discoveries and diagnostics | Canonical jobs | Yes | Created, started, polled and observed completed and partial runs. Pause, resume, cancel and recover use gateway-advertised actions and were outside the smoke exercise. |
| Data Explorer | Job-scoped, paginated results and record details | Results and artifacts | Yes | Rendered a real result and failure. Verified Markdown and escaped HTML source preview. Dataset catalog, global filters and server sorting await appropriate API contracts. |
| Entity Graph | Unavailable state | Awaiting service | Gated | Semantic graph navigation is reserved for evidence-backed relationships. |
| Entity Details | Unavailable state | Awaiting service | Gated | Profiles require an entity service. |
| Reports & Exports | JSON download and integrity check | Export and verification | Yes | Verified a real JSON download and integrity response. Additional formats await backend support. |
| Engine Monitor | Current health, queue and capabilities | Health, monitor and capability APIs | Yes | Verified live telemetry retrieval and Browser-Use status. Costs and historical analytics await telemetry APIs. |
| Settings | Read-only engine settings and section routes | Engine settings | Partial | Read back configured origins and engine limits. Profile, credential and privacy mutations await product settings APIs. |
| Authentication | Operator sign-in and sign-out | Operator bearer session | Yes | Verified rejected login, successful login, logout and signed-in access after page reload. Registration and password recovery depend on the operator administrator. |
| Notifications | Header control and unavailable state | Awaiting service | Gated | Notification delivery awaits a notification service. |

## Visual and accessibility checks

Six Chromium captures cover 360, 768, 1024, 1440, 1672 and 1920 CSS-pixel widths. The reference comparison records layout decisions and links to the screenshots. Axe reported zero selected WCAG A/AA violations on the narrow homepage and authenticated export page in the tested states. [Reference comparison](visual-contract.md)

## Native integration checks

The Windows Playwright suite compared live OpenAPI with the versioned snapshot and exercised the real API, scheduler and HTTP adapter. The authorized example crawl produced a completed job, actual result data, Markdown and HTML artifacts and a downloadable JSON export. An authorized URL with a failing HTTP response produced a partial job and a failed result. The gateway rejected an out-of-scope origin. The offline browser suite exercised the unavailable state. The reload test verified that server-backed data reappeared after signing in again.

Automated cases use a disposable native gateway and storage. Browser-engine execution requires a separate verification run.

## Container integration checks

The standalone frontend image built successfully and Nginx accepted its runtime configuration. The core Compose smoke test exercised a deep link, authenticated same-origin gateway calls, the real HTTP crawl, paginated results and JSON export. It then stopped and restarted the disposable gateway. The proxy reported the outage, the previous session expired and a fresh session retrieved the saved completed run.

The local build, lint and generated contract checks passed. Playwright passed all three offline tests and four live-mode tests. The offline-only test is skipped in live mode.
