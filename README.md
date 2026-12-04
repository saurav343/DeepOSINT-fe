# DataMine AI

DataMine AI is the browser workspace for the DeepOSINT gateway. React, strict TypeScript, React Router and Vite build a static frontend. A server-side reverse proxy gives the browser one origin for the app and the public `/api/v1` contract. The backend can move between processes or containers behind this boundary.

## Start the workspace

Use Node.js 24.21.0 or later.

```powershell
npm ci
npm run dev
```

Open http://127.0.0.1:3000. For a live connection, put `API_INTERNAL_URL=http://127.0.0.1:<gateway-port>` in `.env.local` and restart Vite. Start an actual DeepOSINT gateway and configure its operator password, storage directory and authorized origins as described in the [integration guide](docs/integration.md).

The home composer supports session-local drafts, manual URL attachments and local file selection. Use **Advanced Options → Open manual crawl planner** to validate an authorized structured crawl. Create the run, then use **Start run** to dispatch it. The natural-language draft stays in the workspace.

## Verify

```powershell
npm run lint
npm run contract:check
npm run build
npx playwright install chromium
npm test
$env:DATAMINE_E2E_LIVE = '1'
npm test
Remove-Item Env:DATAMINE_E2E_LIVE
```

The live suite expects the sibling `DeepOSINT-be` virtual environment and starts the actual gateway with disposable storage and operator credentials. Its egress allowlist contains only `https://example.com`. Set `DATAMINE_BACKEND_DIR` when the backend is located elsewhere.

## Deploy

```powershell
docker build -t datamine-frontend .
docker run --rm -p 127.0.0.1:3000:8080 -e API_INTERNAL_URL=http://gateway-host:8000 datamine-frontend
```

Use a gateway origin reachable from the container. For a Compose deployment with the sibling backend, use `docker compose -f deploy/compose.core.yml up --build` after configuring the backend environment. Put a TLS-terminating reverse proxy in front of publicly served deployments.

- [Integration and deployment guide](docs/integration.md)
- [Implementation and verification matrix](docs/status.md)
- [Desktop homepage capture](docs/screenshots/home-1672x941.png)
- [Narrow homepage capture](docs/screenshots/home-360x800.png)
