# Deployment guide

Use the existing frontend README and integration guide. Keep API_INTERNAL_URL server-side. The Nginx image retains same-origin API proxying, SPA fallback, liveness and a non-root runtime. Its API location already disables response and request buffering. Revisit body limits and timeouts against the published upload and event contracts before enabling them.
