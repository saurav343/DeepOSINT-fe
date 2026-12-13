# Known limitations and freeze classification

## FRONTEND_IMPLEMENTATION_REQUIRED

None identified within the approved V1.0 frontend scope. The recursive extraction schema editor, local browser workflow editor, graph branch collapse, validation, review states and service capability gates are implemented.

## BACKEND_DEPENDENT

Future services are not represented as integrated. Conversations, AI planning, projects, imports, discovery, dataset catalogs, entity graph/details, writable settings, notifications, account recovery and streaming adapters require published, authenticated gateway contracts and capabilities. Browser workflow and extraction schema drafts remain local because the current public gateway job contract does not accept these fields. JSON export is the currently supported export; richer export configuration requires an API contract.

## RUNTIME_VERIFICATION_REQUIRED

Before enabling workflow execution, verify a released compatible gateway contract, authorization, limits, idempotency and real browser-provider behavior. Repeat live integration and Docker deployment checks against the target release environment. Manual screen-reader and browser/device accessibility review remains necessary in addition to automated axe checks.

## OPTIONAL_FUTURE_ENHANCEMENT

Client-side virtualization may be considered if future APIs deliver substantially larger local result pages or graph neighborhoods. Current result paging and graph input caps keep current V1 presentation bounded. Additional graph layouts and export formats are outside this freeze scope.
