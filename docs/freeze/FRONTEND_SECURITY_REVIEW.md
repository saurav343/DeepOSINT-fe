# Security review

Bearer credentials remain in memory. The API client limits credential-bearing requests to same-origin /api/v1, rejects redirects and cancels outstanding requests when the session changes. Cache clearing and expiry remain in the existing session manager. API error text uses local status mappings and shows the gateway request ID when available.

Conversation Markdown and crawl artifacts suppress remote media and active HTML. HTML artifacts render as escaped source. Fixtures live under e2e and outside the Vite production entry. Future settings forms keep values on the page. CSP compatibility and authority for future provider credentials require review as contracts ship.
