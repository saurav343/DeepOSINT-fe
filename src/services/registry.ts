import { useCapabilities, useSession } from './capabilities'

export const services = {
  auth: { title: 'Operator sign in', capability: null, owner: 'Operator gateway', note: 'Single-operator password authentication.' },
  projects: { title: 'Projects and datasets', capability: 'datasets', owner: 'Dataset service', note: 'Persistent datasets with entity counts and source citations.' },
  conversations: { title: 'Workspace job & status', capability: 'datasets', owner: 'Workspace orchestrator', note: 'Live Mode A/B/C job progress, task stages, extraction, and retry controls.' },
  plans: { title: 'Mining plan editor', capability: 'ai_planning', owner: 'Intelligence planner', note: 'Natural-language planning, custom schemas, and stop conditions.' },
  ai: { title: 'AI mining plan', capability: 'ai_planning', owner: 'Intelligence planner', note: 'Natural-language planning, custom schemas, and stop conditions.' },
  imports: { title: 'Bulk CSV / Excel imports', capability: 'csv_xlsx_import', owner: 'Bulk ingestion parser', note: 'Safe CSV/XLSX upload validation, formula protection, and chunked batches.' },
  discovery: { title: 'Zero-URL discovery', capability: 'zero_url_discovery', owner: 'Discovery engine', note: 'Autonomous source planning with fail-closed domain approval.' },
  graphs: { title: 'Entity knowledge graph', capability: 'entity_graph', owner: 'Graph gateway', note: 'Interactive Neo4j/SQLite entity relationships and conflict inspection.' },
  graph: { title: 'Entity knowledge graph', capability: 'entity_graph', owner: 'Graph gateway', note: 'Interactive Neo4j/SQLite entity relationships and conflict inspection.' },
  entities: { title: 'Entity details', capability: 'entity_details', owner: 'Graph gateway', note: 'Entity neighborhood, normalized claims, and provenance citations.' },
  exports: { title: 'Dataset exports', capability: 'json_export', owner: 'Export generator', note: 'JSON, CSV, multi-sheet XLSX, GraphML, and evidence manifests.' },
  models: { title: 'Providers and secrets', capability: 'providers', owner: 'Credential vault & registry', note: 'Configured acquisition/search providers, Ollama models, and DPAPI secret vault.' },
  notifications: { title: 'Runtime preferences', capability: 'backups', owner: 'Settings & ops store', note: 'Retention policies, search defaults, and session revocation controls.' },
  streaming: { title: 'Live streaming updates', capability: 'streaming', owner: 'Event stream', note: 'SSE event streams remain disabled; pages poll gateway status cleanly.' },
} as const

export type Service = keyof typeof services

export function useIntegration(service: Service) {
  const signedIn = useSession()
  const capabilities = useCapabilities()
  const meta = services[service]
  const cap = meta.capability ? capabilities.data?.[meta.capability] : undefined
  if (!signedIn) {
    return {
      configured: false,
      status: 'Sign in required' as const,
      title: meta.title,
      owner: meta.owner,
      note: meta.note,
    }
  }
  const available = Boolean(cap && cap.implemented === true && cap.configured === true && cap.permitted === true && (cap.health === 'available' || cap.health === 'ready'))
  const status = !cap
    ? 'Checking'
    : cap.implemented !== true
      ? 'Not implemented'
      : cap.health === 'blocked'
        ? 'Blocked'
        : cap.configured !== true
          ? 'Disabled'
          : available
            ? 'Available'
            : 'Unavailable'
  return {
    configured: available,
    status,
    title: meta.title,
    owner: meta.owner,
    note: meta.note,
  }
}
