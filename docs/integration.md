# DeepOSINT integration

## Native Windows gateway

From the sibling backend, generate an operator password hash with `.venv\Scripts\python.exe -m api.config`. Set `DATAMINE_API_PASSWORD_HASH` in the gateway process and configure `DEEPOSINT_SCOPE__AUTHORIZED_ORIGINS` with the JSON array of approved origins. Use a dedicated absolute data directory outside OneDrive with `DATAMINE_API_DATA_DIRECTORY`.

If the local port is already used by another service, use an available port. For example:

```powershell
$env:DATAMINE_API_PORT = '18000'
.venv\Scripts\python.exe -m api
```

Set `API_INTERNAL_URL=http://127.0.0.1:18000` in the frontend's `.env.local` for this example. Check the gateway’s `/health/ready` and `/openapi.json` directly on the server side. Keep proxy and gateway environment settings in their respective processes.

## Contract workflow

The frontend snapshot and manifest come from the implemented FastAPI contract in `DeepOSINT-be/contracts`. The pre-HTTP audit contains schemas used for historical context. The deployed `/openapi.json` is authoritative for transport behavior.

```powershell
npm run contract:generate
$env:DATAMINE_CONTRACT_URL = 'http://127.0.0.1:18000/openapi.json'
npm run contract:check
Remove-Item Env:DATAMINE_CONTRACT_URL
```

Update the OpenAPI file, version metadata and manifest together. CI checks the checksum and generated types. The optional live URL check compares the complete JSON contract. Planner defaults and ranges are generated from the public DTO.

## Sessions and job behavior

The gateway returns an operator bearer credential. The application keeps it in memory and clears the active query cache on expiration, identity change or logout. Reloads prompt for sign-in. Stored runs and exports reappear after sign-in. The current API uses explicit bearer headers and provides no cookie authentication or CSRF token contract.

The client authorizes origins through the gateway, requests validation, creates with an idempotency key and starts the returned job explicitly. Actions come from the canonical job actions endpoint. Active run state and diagnostics use polling while the view is open. No HTTP mutation is retried automatically. Exports and artifact files are downloaded through authorized job-scoped requests.

## Deployment profiles

- **Host development** uses Vite and a native Windows gateway. The browser uses the frontend origin.
- **Container core** uses the frontend image with the sibling core Compose service. Only the frontend port is mapped to Windows. The gateway is reachable by internal DNS, and Crawl4AI uses the writable data volume for its cache. Preserve a single gateway scheduler owner. Run the disposable PowerShell smoke test with `./scripts/smoke-compose.ps1` from the frontend directory.
- **Future browser execution** needs a backend-owned isolated browser service and corresponding capabilities. The frontend can reflect that availability through the same gateway contract.

The frontend image runs unprivileged on port 8080 and expects a server-side runtime `API_INTERNAL_URL`. The container health check tests frontend liveness. Operator health controls display gateway reachability and engine readiness separately from frontend liveness.

Artifact data is untrusted. Markdown discards raw HTML, images and clickable links. HTML previews display escaped source. PNG previews force an image MIME type. Inline previews have a size limit, and binary downloads are requested through the authenticated gateway.
