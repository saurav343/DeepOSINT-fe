import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { Background, Controls, MiniMap, ReactFlow, type Edge, type Node } from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { useSession } from '../../services/capabilities'
import { workspaceApi, type GraphPayload } from '../../services/workspaceApi'
import { Empty, ErrorMessage, Modal } from '../../shared/ui'
import { ServicePage, Sources, type Source } from './Workspace'

export type Entity = {
  id: string
  title: string
  type: string
  depth: number
  attributes?: Record<string, string>
  sources?: Source[]
  openConflicts?: number
}
export type Relation = { id: string; from: string; to: string; kind: string; sources: Source[] }

export function EntityDetails({ entity }: { entity?: Entity }) {
  const { entityId } = useParams()
  const [searchParams] = useSearchParams()
  const signedIn = useSession()
  const datasetId = searchParams.get('dataset') ?? ''

  const nbQuery = useQuery({
    queryKey: ['entity-neighborhood', datasetId, entityId],
    enabled: !entity && signedIn && Boolean(datasetId) && Boolean(entityId) && entityId !== 'example',
    queryFn: () => workspaceApi.getEntityNeighborhood(datasetId, entityId!, 2, 100),
  })

  if (entity) {
    return <div className="panel">
      <h3>{entity.title}</h3>
      <p><span className="badge">{entity.type}</span>{Boolean(entity.openConflicts) && <span className="badge">{entity.openConflicts} conflict</span>}</p>
      {entity.attributes && <dl className="key-values">{Object.entries(entity.attributes).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>}
      {entity.sources && <Sources sources={entity.sources} />}
    </div>
  }

  const raw = nbQuery.data as Record<string, unknown> | undefined
  const loadedEnt = raw?.entity as Record<string, unknown> | undefined
  const identity = loadedEnt?.identity as Record<string, unknown> | undefined
  const claims = (loadedEnt?.attribute_claims as Array<Record<string, unknown>>) ?? []
  const rels = (raw?.relationships as Array<Record<string, unknown>>) ?? []
  const conflicts = (raw?.conflicts as Array<Record<string, unknown>>) ?? []

  return <ServicePage service="entities" title={identity ? String(identity.canonical_name) : 'Entity profile'}>
    <ErrorMessage error={nbQuery.error} />
    {loadedEnt ? <>
      <div className="panel">
        <div className="action-row">
          <span className="badge">{String(identity?.entity_type ?? 'Entity')}</span>
          <span className="badge">Store: {String(raw?.backing_store ?? 'sqlite_outbox')}</span>
          <Link className="outline" to={`/graphs/${encodeURIComponent(datasetId)}`}>Back to graph</Link>
        </div>
        <h2>Attribute claims ({claims.length})</h2>
        <ul className="record-list">{claims.map((cl, idx) => <li key={idx}>
          <strong>{String(cl.field_id)}</strong>
          <span>{String(cl.normalized_value ?? cl.original_value ?? '')}</span>
          <span className="badge">{String(cl.claim_status ?? 'accepted')}</span>
        </li>)}</ul>
      </div>
      <div className="panel">
        <h2>Neighborhood relationships ({rels.length}) &amp; conflicts ({conflicts.length})</h2>
        <ul className="record-list">{rels.map((r, idx) => <li key={idx}>
          <strong>{String(r.relationship_type)}</strong>
          <span>{String(r.source_entity_id)} → {String(r.target_entity_id)}</span>
          <span className="badge">{String(r.status ?? 'accepted')}</span>
        </li>)}</ul>
        {conflicts.length > 0 && <pre>{JSON.stringify(conflicts, null, 2)}</pre>}
      </div>
    </> : <Empty title={entityId && entityId !== 'example' && !datasetId ? 'Specify dataset query parameter' : 'Select an entity'}>
      <p>Choose an entity from the Knowledge Graph or Dataset Records table to view attribute claims, neighborhood links, and source evidence.</p>
    </Empty>}
  </ServicePage>
}

export function Graph({ entities, relationships, loading, expand }: {
  entities?: Entity[]
  relationships?: Relation[]
  loading?: boolean
  expand?: (id: string) => void
}) {
  const { graphId } = useParams()
  const signedIn = useSession()
  const isFixture = Array.isArray(entities) || Array.isArray(relationships)
  const [selectedDataset, setSelectedDataset] = useState(graphId ?? '')
  const [typeFilter, setTypeFilter] = useState('')
  const [queryText, setQueryText] = useState('')
  const [selectedNodeId, setSelectedNodeId] = useState('')
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())
  const [citationRel, setCitationRel] = useState<Relation | null>(null)
  const [neighborhood, setNeighborhood] = useState<Record<string, unknown> | null>(null)
  const [nbError, setNbError] = useState<unknown>()

  const datasetsQuery = useQuery({
    queryKey: ['datasets'],
    enabled: !isFixture && signedIn,
    queryFn: () => workspaceApi.listDatasets('', 0, 25),
  })
  const activeDataset = graphId || selectedDataset || (datasetsQuery.data?.items[0]?.dataset_id ?? '')

  const liveGraphQuery = useQuery({
    queryKey: ['dataset-graph', activeDataset, typeFilter, queryText],
    enabled: !isFixture && signedIn && Boolean(activeDataset) && activeDataset !== 'example',
    queryFn: () => workspaceApi.getDatasetGraph(activeDataset, {
      entity_type: typeFilter || undefined,
      q: queryText || undefined,
      max_nodes: 120,
      max_edges: 250,
    }),
  })

  const livePayload: GraphPayload | undefined = liveGraphQuery.data
  const rawEntities: Entity[] = useMemo(() => {
    if (isFixture) return entities ?? []
    return (livePayload?.nodes ?? []).map(n => ({
      id: n.id,
      title: n.title,
      type: n.type,
      depth: 0,
      openConflicts: n.open_conflicts,
      attributes: Object.fromEntries(Object.entries(n.attributes).map(([k, v]) => [k, String(v ?? '')])),
      sources: n.sources.map(s => ({ id: s.id, label: s.label, url: s.url, observedAt: s.observed_at ?? undefined })),
    }))
  }, [entities, isFixture, livePayload])

  const rawRelations: Relation[] = useMemo(() => {
    if (isFixture) return relationships ?? []
    return (livePayload?.edges ?? []).map(e => ({
      id: e.id,
      from: e.from,
      to: e.to,
      kind: e.kind,
      sources: e.sources.map(s => ({ id: s.id, label: s.label, url: s.url, observedAt: s.observed_at ?? undefined })),
    }))
  }, [isFixture, livePayload, relationships])

  const types = useMemo(() => [...new Set(rawEntities.map(e => e.type))], [rawEntities])
  const needle = queryText.trim().toLowerCase()
  const filteredEntities = rawEntities.filter(e =>
    (!typeFilter || e.type === typeFilter) && (!needle || `${e.title} ${e.type}`.toLowerCase().includes(needle)),
  )

  const activeNodeId = selectedNodeId && filteredEntities.some(e => e.id === selectedNodeId)
    ? selectedNodeId
    : (filteredEntities[0]?.id ?? '')

  // Hide outgoing children when a parent branch is collapsed
  const hiddenIds = useMemo(() => {
    const hidden = new Set<string>()
    for (const r of rawRelations) {
      if (collapsed.has(r.from) && r.to !== r.from) hidden.add(r.to)
    }
    return hidden
  }, [collapsed, rawRelations])

  const visibleEntities = filteredEntities.filter(e => !hiddenIds.has(e.id))
  const visibleIdSet = new Set(visibleEntities.map(e => e.id))
  const visibleRelations = rawRelations.filter(r => visibleIdSet.has(r.from) && visibleIdSet.has(r.to))

  const rfNodes: Node[] = useMemo(() => visibleEntities.map((e, idx) => ({
    id: e.id,
    data: { label: `${e.title} (${e.type}${e.openConflicts ? ' · conflict' : ''})` },
    position: { x: 40 + (idx % 4) * 230, y: 40 + Math.floor(idx / 4) * 120 },
  })), [visibleEntities])

  const rfEdges: Edge[] = useMemo(() => visibleRelations.map(r => ({
    id: r.id,
    source: r.from,
    target: r.to,
    label: r.kind,
  })), [visibleRelations])

  const childCount = rawRelations.filter(r => r.from === activeNodeId).length
  const isCollapsed = collapsed.has(activeNodeId)
  const selectedEntity = visibleEntities.find(e => e.id === activeNodeId)

  async function handleExpandNeighborhood() {
    if (expand && activeNodeId) { expand(activeNodeId); return }
    if (!activeDataset || !activeNodeId || isFixture) return
    setNbError(undefined)
    try {
      setNeighborhood(await workspaceApi.getEntityNeighborhood(activeDataset, activeNodeId, 2, 80))
    } catch (err) { setNbError(err) }
  }

  const content = <section aria-label="Entity relationships" className="panel">
    <ErrorMessage error={datasetsQuery.error || liveGraphQuery.error || nbError} />
    {!isFixture && signedIn && <div className="action-row">
      <label>Dataset<select value={activeDataset} onChange={e => { setSelectedDataset(e.target.value); setNeighborhood(null) }}>
        {(datasetsQuery.data?.items ?? []).map(d => <option key={d.dataset_id} value={d.dataset_id}>{d.dataset_id} ({d.entity_count} entities)</option>)}
      </select></label>
      {livePayload && <>
        <span className="badge">Store: {livePayload.backing_store}</span>
        <span className="badge">{livePayload.counts.total_entities} entities · {livePayload.counts.total_relationships} relationships</span>
        {livePayload.counts.total_conflicts > 0 && <span className="badge">{livePayload.counts.total_conflicts} conflict(s)</span>}
      </>}
    </div>}

    <div className="fields">
      <label>Entity type<select value={typeFilter} onChange={e => setTypeFilter(e.target.value)}>
        <option value="">All types</option>
        {types.map(t => <option key={t} value={t}>{t}</option>)}
      </select></label>
      <label>Find entity<input value={queryText} onChange={e => setQueryText(e.target.value)} placeholder="Search entities" /></label>
      <label>Inspect node<select value={activeNodeId} onChange={e => setSelectedNodeId(e.target.value)}>
        <option value="">All visible nodes ({visibleEntities.length})</option>
        {visibleEntities.map(e => <option key={e.id} value={e.id}>{e.title} ({e.type})</option>)}
      </select></label>
    </div>

    {loading && <p className="muted">Loading entity graph…</p>}
    {!visibleEntities.length ? <Empty title="No entity relationships to display"><p>Adjust filters or extract entities into this dataset first.</p></Empty> : <>
      <div className="action-row">
        {childCount > 0 && <button type="button" className="outline" onClick={() => {
          const next = new Set(collapsed)
          if (isCollapsed) next.delete(activeNodeId); else next.add(activeNodeId)
          setCollapsed(next)
        }}>
          {isCollapsed ? `Expand branch (${childCount} entity)` : `Collapse branch (${childCount} entity)`}
        </button>}
        {!isFixture && activeNodeId && <button type="button" className="outline" onClick={handleExpandNeighborhood}>
          Query 2-hop neighborhood
        </button>}
        {visibleRelations.map(r => <button key={r.id} type="button" className="outline" onClick={() => setCitationRel(r)}>
          {r.kind} evidence
        </button>)}
      </div>

      <div className="graph-viewport">
        <ReactFlow
          nodes={rfNodes}
          edges={rfEdges}
          fitView
          onNodeClick={(_, node) => setSelectedNodeId(node.id)}
        >
          <Background />
          <Controls />
          <MiniMap />
        </ReactFlow>
      </div>

      {selectedEntity && <EntityDetails entity={selectedEntity} />}
      {neighborhood && <div className="panel"><h3>Neighborhood query ({String(neighborhood.backing_store)})</h3><pre>{JSON.stringify(neighborhood, null, 2)}</pre></div>}
    </>}

    {citationRel && <Modal title={`Relationship: ${citationRel.kind}`} onClose={() => setCitationRel(null)}>
      <Sources sources={citationRel.sources} />
    </Modal>}
  </section>

  if (isFixture) return content
  return <ServicePage service="graph" title="Knowledge Graph Explorer">{content}</ServicePage>
}
