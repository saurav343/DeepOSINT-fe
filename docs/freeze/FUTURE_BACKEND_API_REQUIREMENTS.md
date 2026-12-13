# Future backend API requirements

**PROPOSED_NOT_IMPLEMENTED** applies to each service below. Operation names describe behavior and do not assign HTTP paths.

| Service and capability | Operations and minimum request | Minimum response |
| --- | --- | --- |
| Conversations · conversations | List/search, get, rename, archive, post message, stop generation. IDs, text, attachments, cursor and search term | Conversation ID and revision, messages with role/text/citations/actions, status and continuation cursor |
| AI planning · ai_planning | List providers/models, generate, revise, approve. Objective, model ID, scope, schema, workflow, budget and revision | Validated draft, provider metadata, warnings, plan revision and approved job reference |
| Projects · projects | List/search, create, rename, archive, list associated resources. Name, project ID, expected revision and cursor | Project ID, revision, status, resource references and cursor |
| Imports · csv_xlsx_import | Upload, inspect sheets, preview, change mapping, validate and approve. Upload ID, sheet, mapping, scope and cursor | Progress, normalized preview rows, row-specific errors, duplicates, normalized origins and import ID |
| Discovery · zero_url_discovery | Request search, poll or stream, review and approve selections. Topic, geography, industry, provider, exclusions, target IDs | Discovery ID, progress, sources, target IDs, provenance and next cursor |
| Datasets · datasets | Browse, inspect schema, query and review duplicates. Dataset ID, cursor, stable sort, filters and fields | Dataset schema, result page, evidence, duplicate state and next cursor |
| Graph and entities · entity_graph, entity_details | Bounded neighborhood, search, expand, entity details. IDs, depth, node/relationship filters, cursor and caps | Typed nodes and edges, evidence, truncation flag, cursor, observations and entity resolution history |
| Exports · export_jobs | List formats, request, list, check status and download. Dataset or graph IDs, field list, record selection and filters | Export ID, status, supported format, progress if known, authorized download and expiry |
| Writable settings · writable_settings | Read, edit, test connection. Section, revision, validated patch and write-only secrets if supported | Sanitized current values, field issues and safe connection result |
| Notifications · notifications | List, unread count, mark read, preferences. Cursor, event IDs and expected revision | Authorized notification summaries, unread count, preferences revision and cursor |
| Accounts · accounts | Profile, sessions, role capabilities, registration and password recovery | Verified identity, permissions, expiry and safe flow status |
| Streaming · streaming | Start or resume authorized resource stream with a cursor or Last-Event-ID | Stable event ID, ordered per-resource sequence, typed payload and authoritative snapshot cursor |

All operations need authenticated resource ownership checks, bounded stable pagination, structured safe errors with request IDs, explicit capabilities and versioned schemas. Mutation contracts should specify idempotency, conflicts, revision checks and cancellation. Streams need documented replay windows, expiry, resumption, limits and terminal events.
