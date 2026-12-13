import { api, ApiError, download, payload, type Schema } from './api'

function envelopeData<T>(result: { data?: { data: unknown }; error?: unknown }): T {
  return payload(result).data as T
}

export type AcquisitionFailureSummary = {
  category: string
  code: string
  stage: string
  explanation: string
  http_status: number | null
  provider: string | null
  retryable: boolean
  target_dispatched: boolean
  duration_seconds: number
  task_id: number | null
  url: string | null
  failed_count: number
  blocked_count: number
  recommended_action: string
}

export type WorkspaceJobItem = {
  id: string
  dataset_id: string
  mode: 'prompt_url' | 'bulk' | 'discovery'
  stage: string
  status: string
  acquisition_status?: string | null
  extraction_status?: string
  coverage_status?: string
  extraction_summary?: {
    records?: number
    verified_records?: number
    missing_only_records?: number
    unverified_records?: number
    record_coverage?: {
      detected: number
      processed: number
      rejected: number
      unprocessed: number
      unsupported_sources?: number
      limit: number
      per_source_limit: number
    }
    model_inputs?: { processed: number; skipped: number; failed: number; structured_completed?: number; grounded: number }
    supported_fields?: string[]
    missing_fields?: string[]
    coverage_status?: string
    schema_version?: number
  }
  prompt: string
  progress_mode: 'stage_based' | 'indeterminate'
  crawl_job_id: string | null
  child_crawl_job_ids: string[]
  plan_id: string | null
  discovery_job_id: string | null
  visual_job_id: string | null
  input_target_count: number
  task_counts: Record<string, number>
  pages_processed: number
  successful_pages?: number
  failed_pages?: number
  policy_blocked_pages?: number
  elapsed_seconds?: number
  acquisition_failure?: AcquisitionFailureSummary | null
  sources_discovered: number
  pending_approvals: number
  accepted_entities: number
  accepted_relationships: number
  conflicts_detected: number
  stop_reason: string | null
  discovery: Record<string, unknown> | null
  created_at: number
  updated_at: number
}

export type WorkspacePlanReview = {
  plan_id: string
  dataset_id: string
  valid: boolean
  original_objective: string
  unresolved_requirements: string[]
  unsupported_requirements: string[]
  extraction_strategy: 'offline_css_selectors' | 'semantic_labels'
  interpreted_objective: {
    cardinality: 'auto' | 'single' | 'multiple'
    fields: Array<{ field_id: string; labels: string[]; kind: string; required: boolean }>
    primary_key_fields: string[]
  }
  seeds: string[]
  crawl_budget: Pick<Schema['WorkspacePlanInput'], 'max_depth' | 'max_pages' | 'max_retries' | 'max_duration_seconds'>
}

export type DatasetSummary = {
  dataset_id: string
  record_count?: number
  schema_version?: number | null
  schema_fields?: string[]
  evidence_count?: number
  entity_count: number
  relationship_count: number
  conflict_count: number
  open_conflict_count: number
  crawl_job_ids: string[]
  discovery_jobs: Array<Record<string, unknown>>
  visual_jobs: Array<Record<string, unknown>>
  app_jobs: Array<Record<string, unknown>>
}

export type DatasetRecordItem = {
  entity_id: string
  canonical_name: string
  entity_type: string
  primary_domain: string | null
  validation_status: string
  missing_fields: string[]
  source_urls: string[]
  artifact_hashes: string[]
  accepted_claims: Array<{
    claim_id: string
    field_id: string
    value: unknown
    status: string
    source_urls: string[]
    artifact_sha256s: string[]
    quotes: string[]
  }>
  provisional_claims: Array<{
    claim_id: string
    field_id: string
    value: unknown
    status: string
    source_urls: string[]
    artifact_sha256s: string[]
    quotes: string[]
  }>
  conflicts: Array<Record<string, unknown>>
}

export type StructuredRecordItem = {
  app_job_id?: string | null
  record_id: string
  schema_id?: string
  schema_version?: number
  natural_key?: string
  record_type?: string
  cardinality?: string
  coverage_status?: string
  missing_required_fields?: string[]
  source_url: string
  artifact_sha256: string | null
  quality: { status: string }
  fields: Array<{
    assertion_id?: string
    field_id: string
    value: unknown
    raw?: string | null
    value_type?: string
    status: string
    reason: string | null
    source_url?: string | null
    artifact_sha256?: string | null
    evidence: Array<{
      evidence_id?: string
      source_url: string
      final_url?: string | null
      artifact_sha256: string
      start?: number
      end?: number
      quote: string
      chunk_id?: string
      method?: string
      offset_basis?: 'artifact_utf8_chars'
      record_start?: number
      record_end?: number
      transform?: string
    }>
  }>
}

export type BulkPreviewData = {
  format: 'csv' | 'xlsx' | 'url_list'
  sheets: string[]
  selected_sheet: string | null
  columns: string[]
  url_column: string | null
  total_rows: number
  valid_count: number
  invalid_count: number
  duplicate_count: number
  authorized_origins: string[]
  unapproved_origins: string[]
  authorized_urls: string[]
  valid_urls: string[]
  rows_truncated: boolean
  rows: Array<{
    row_number: number
    raw_url: string
    canonical_url: string | null
    origin_url: string | null
    label: string | null
    valid: boolean
    duplicate: boolean
    authorized: boolean
    error: string | null
    metadata: Record<string, string>
  }>
}

export type GraphSourceRef = {
  id: string
  label: string
  url: string
  quote?: string | null
  artifact_sha256?: string | null
  observed_at?: string | null
}

export type GraphNodeData = {
  id: string
  title: string
  type: string
  primary_domain: string | null
  validation_status: string
  open_conflicts: number
  missing_fields: string[]
  attributes: Record<string, unknown>
  sources: GraphSourceRef[]
}

export type GraphEdgeData = {
  id: string
  from: string
  to: string
  kind: string
  validation_status: string
  sources: GraphSourceRef[]
}

export type GraphPayload = {
  dataset_id: string
  backing_store: string
  materialization_complete: boolean
  counts: {
    total_entities: number
    total_relationships: number
    total_conflicts: number
    returned_nodes: number
    returned_edges: number
  }
  nodes: GraphNodeData[]
  edges: GraphEdgeData[]
  conflicts: Array<Record<string, unknown>>
}

export type CredentialRecord = {
  name: string
  configured: boolean
  source: string
  backend: string
  masked_preview: string | null
  fingerprint: string | null
  updated_at: string | null
  legacy_env_present: boolean
  legacy_env_names: string[]
}

export const workspaceApi = {
  async planWorkspace(
    body: Partial<Schema['WorkspacePlanInput']> &
      Pick<Schema['WorkspacePlanInput'], 'prompt' | 'seeds' | 'authorized_origins'>,
  ) {
    const payloadBody: Schema['WorkspacePlanInput'] = {
      allow_cloud_ai: false,
      max_ai_calls: 8,
      max_ai_tokens: 24000,
      max_depth: 0,
      max_pages: 10,
      max_retries: 1,
      max_duration_seconds: 120,
      output_format: 'json',
      provider: 'auto',
      ...body,
    }
    return envelopeData<WorkspacePlanReview>(await api.POST('/api/v1/workspace/plan', { body: payloadBody }))
  },
  async listWorkspaceJobs(offset = 0, limit = 20) {
    return envelopeData<{ items: WorkspaceJobItem[]; next_offset: number | null }>(
      await api.GET('/api/v1/workspace/jobs', { params: { query: { offset, limit } } }),
    )
  },
  async createWorkspaceJob(
    body: Partial<Schema['WorkspaceJobInput']> & Pick<Schema['WorkspaceJobInput'], 'mode'>,
    idempotencyKey?: string,
  ) {
    const payloadBody: Schema['WorkspaceJobInput'] = {
      prompt: '',
      provider: 'auto',
      max_depth: 0,
      max_pages: 10,
      max_pages_per_batch: 25,
      max_retries: 1,
      max_duration_seconds: 120,
      max_ai_calls: 8,
      max_ai_tokens: 24000,
      max_queries: 12,
      max_rounds: 4,
      max_entities: 100,
      allow_cloud_ai: false,
      allow_external_search: false,
      allow_query_transmission: false,
      search_spend_approved: false,
      model_provider: 'none',
      output_format: 'json',
      start_immediately: false,
      ...body,
    }
    return envelopeData<WorkspaceJobItem>(
      await api.POST('/api/v1/workspace/jobs', {
        body: payloadBody,
        params: { header: idempotencyKey ? { 'idempotency-key': idempotencyKey } : undefined },
      }),
    )
  },
  async getWorkspaceJob(appJobId: string) {
    return envelopeData<WorkspaceJobItem>(
      await api.GET('/api/v1/workspace/jobs/{app_job_id}', { params: { path: { app_job_id: appJobId } } }),
    )
  },
  async extractWorkspaceJob(appJobId: string) {
    return envelopeData<WorkspaceJobItem>(
      await api.POST('/api/v1/workspace/jobs/{app_job_id}/extract', { params: { path: { app_job_id: appJobId } } }),
    )
  },
  async actionWorkspaceJob(
    appJobId: string,
    action: 'start' | 'pause' | 'resume' | 'cancel' | 'recover' | 'retry_failed',
  ) {
    return envelopeData<WorkspaceJobItem>(
      await api.POST('/api/v1/workspace/jobs/{app_job_id}/actions/{action}', {
        params: { path: { app_job_id: appJobId, action } },
      }),
    )
  },
  async parseBulk(body: Partial<Schema['BulkParseInput']>) {
    const payloadBody: Schema['BulkParseInput'] = { filename: 'targets.csv', ...body }
    return envelopeData<BulkPreviewData>(await api.POST('/api/v1/bulk/parse', { body: payloadBody }))
  },
  async submitBulk(
    body: Partial<Schema['WorkspaceJobInput']> & Pick<Schema['WorkspaceJobInput'], 'mode'>,
    idempotencyKey?: string,
  ) {
    const payloadBody: Schema['WorkspaceJobInput'] = {
      prompt: 'Bulk URL extraction batch',
      provider: 'auto',
      max_depth: 0,
      max_pages: 10,
      max_pages_per_batch: 25,
      max_retries: 1,
      max_duration_seconds: 120,
      max_ai_calls: 8,
      max_ai_tokens: 24000,
      max_queries: 12,
      max_rounds: 4,
      max_entities: 100,
      allow_cloud_ai: false,
      allow_external_search: false,
      allow_query_transmission: false,
      search_spend_approved: false,
      model_provider: 'none',
      output_format: 'json',
      start_immediately: false,
      ...body,
    }
    return envelopeData<WorkspaceJobItem>(
      await api.POST('/api/v1/bulk/submit', {
        body: payloadBody,
        params: { header: idempotencyKey ? { 'idempotency-key': idempotencyKey } : undefined },
      }),
    )
  },
  async listDatasets(q = '', offset = 0, limit = 20) {
    return envelopeData<{ items: DatasetSummary[]; next_offset: number | null; total: number }>(
      await api.GET('/api/v1/datasets', { params: { query: { q, offset, limit } } }),
    )
  },
  async getDataset(datasetId: string) {
    return envelopeData<DatasetSummary>(
      await api.GET('/api/v1/datasets/{dataset_id}', { params: { path: { dataset_id: datasetId } } }),
    )
  },
  async getDatasetRecords(datasetId: string, params?: { q?: string; field?: string; status?: string; offset?: number; limit?: number }) {
    return envelopeData<{
      items: DatasetRecordItem[]
      structured_items?: StructuredRecordItem[]
      structured_total?: number
      canonical_total?: number
      schema?: Record<string, unknown> | null
      next_offset: number | null
      total: number
    }>(
      await api.GET('/api/v1/datasets/{dataset_id}/records', { params: { path: { dataset_id: datasetId }, query: params } }),
    )
  },
  async getDatasetEvidence(datasetId: string, jobId?: string) {
    return envelopeData<{
      dataset_id: string
      claim_evidence: Array<Record<string, unknown>>
      visual_pages: Array<Record<string, unknown>>
      verified_visual_regions: Array<Record<string, unknown>>
      provisional_visual_proposals: Array<Record<string, unknown>>
    }>(
      await api.GET('/api/v1/datasets/{dataset_id}/evidence', {
        params: { path: { dataset_id: datasetId }, query: jobId ? { job_id: jobId } : undefined },
      }),
    )
  },
  async downloadDatasetExport(datasetId: string, fmt: 'json' | 'csv' | 'xlsx' | 'graphml' | 'evidence_manifest', q = '', field = '') {
    const res = await api.GET('/api/v1/datasets/{dataset_id}/export/{fmt}', {
      params: { path: { dataset_id: datasetId, fmt }, query: { q, field } },
      parseAs: 'blob',
    })
    if (res.error) throw new ApiError(res.response.status, 'Export failed.')
    const ext = fmt === 'evidence_manifest' ? 'evidence.json' : fmt
    download(res.data as Blob, `dataset-${datasetId}.${ext}`)
  },
  async downloadDatasetArtifact(datasetId: string, digest: string) {
    const res = await api.GET('/api/v1/datasets/{dataset_id}/artifacts/{digest}', {
      params: { path: { dataset_id: datasetId, digest } },
      parseAs: 'blob',
    })
    if (res.error) throw new ApiError(res.response.status, 'Artifact retrieval failed.')
    download(res.data as Blob, `${digest}.bin`)
  },
  async getDatasetGraph(
    datasetId: string,
    query?: { entity_type?: string; relationship_type?: string; q?: string; max_nodes?: number; max_edges?: number },
  ) {
    return envelopeData<GraphPayload>(
      await api.GET('/api/v1/graph/{dataset_id}', { params: { path: { dataset_id: datasetId }, query } }),
    )
  },
  async getEntityNeighborhood(datasetId: string, entityId: string, depth = 2, limit = 100) {
    return envelopeData<Record<string, unknown>>(
      await api.GET('/api/v1/graph/{dataset_id}/entities/{entity_id}', {
        params: { path: { dataset_id: datasetId, entity_id: entityId }, query: { depth, limit } },
      }),
    )
  },
  async listDiscoveryProviders() {
    return envelopeData<Record<string, unknown>>(await api.GET('/api/v1/discovery/providers'))
  },
  async listDiscoveryJobs(datasetId?: string, limit = 20) {
    return envelopeData<{ jobs: Array<Record<string, unknown>> }>(
      await api.GET('/api/v1/discovery/jobs', {
        params: { query: { ...(datasetId ? { dataset_id: datasetId } : {}), limit } },
      }),
    )
  },
  async planDiscovery(body: Partial<Schema['DiscoveryPlanInput']> & Pick<Schema['DiscoveryPlanInput'], 'prompt'>) {
    const payloadBody: Schema['DiscoveryPlanInput'] = {
      dataset_id: 'default',
      max_queries: 12,
      max_rounds: 4,
      max_pages: 20,
      max_entities: 100,
      allow_external_search: false,
      allow_query_transmission: false,
      search_spend_approved: false,
      max_search_spend_microusd: 0,
      model_provider: 'none',
      test_only_loopback: false,
      ...body,
    }
    return envelopeData<Record<string, unknown>>(await api.POST('/api/v1/discovery/plan', { body: payloadBody }))
  },
  async getDiscoveryJob(jobId: string) {
    return envelopeData<Record<string, unknown>>(
      await api.GET('/api/v1/discovery/jobs/{job_id}', { params: { path: { job_id: jobId } } }),
    )
  },
  async runDiscoveryJob(jobId: string) {
    return envelopeData<Record<string, unknown>>(
      await api.POST('/api/v1/discovery/jobs/{job_id}/run', { params: { path: { job_id: jobId } } }),
    )
  },
  async listDiscoveryApprovals(jobId: string) {
    return envelopeData<{ approvals: Array<Record<string, unknown>> }>(
      await api.GET('/api/v1/discovery/jobs/{job_id}/approvals', { params: { path: { job_id: jobId } } }),
    )
  },
  async approveDiscoveryOrigins(jobId: string, origins: string[]) {
    return envelopeData<Record<string, unknown>>(
      await api.POST('/api/v1/discovery/jobs/{job_id}/approve', {
        params: { path: { job_id: jobId } },
        body: { origins },
      }),
    )
  },
  async resumeDiscoveryJob(jobId: string) {
    return envelopeData<Record<string, unknown>>(
      await api.POST('/api/v1/discovery/jobs/{job_id}/resume', { params: { path: { job_id: jobId } } }),
    )
  },
  async processDiscoveryVisual(jobId: string, visionFallback = false) {
    return envelopeData<Record<string, unknown>>(
      await api.POST('/api/v1/discovery/jobs/{job_id}/visual-process', {
        params: { path: { job_id: jobId }, query: { vision_fallback: visionFallback } },
      }),
    )
  },
  async getFullDiagnostics() {
    return envelopeData<{
      observed_at: string
      overall_status: string
      components: Record<string, Record<string, unknown>>
      metrics: Record<string, unknown>
      notes: string[]
    }>(await api.GET('/api/v1/diagnostics/full'))
  },
  async getProviders() {
    return envelopeData<{
      providers: Array<Record<string, unknown>>
      diagnostics: Record<string, unknown>
    }>(await api.GET('/api/v1/providers'))
  },
  async listCredentials() {
    return envelopeData<{ items: CredentialRecord[] }>(await api.GET('/api/v1/credentials'))
  },
  async setCredential(name: string, value: string) {
    return envelopeData<CredentialRecord>(await api.POST('/api/v1/credentials', { body: { name, value } }))
  },
  async validateCredential(name: string) {
    return envelopeData<Record<string, unknown>>(
      await api.POST('/api/v1/credentials/{name}/validate', { params: { path: { name } } }),
    )
  },
  async deleteCredential(name: string) {
    return envelopeData<Record<string, unknown>>(
      await api.DELETE('/api/v1/credentials/{name}', { params: { path: { name } } }),
    )
  },
  async migrateCredentials(removeUserEnv = false) {
    return envelopeData<Record<string, unknown>>(
      await api.POST('/api/v1/credentials/migrate', { body: { remove_user_env: removeUserEnv } }),
    )
  },
  async getRuntimeSettings() {
    return envelopeData<Record<string, unknown>>(await api.GET('/api/v1/settings/runtime'))
  },
  async updateRuntimeSettings(updates: Record<string, unknown>) {
    return envelopeData<Record<string, unknown>>(
      await api.POST('/api/v1/settings/runtime', {
        body: { updates: updates as Schema['RuntimePreferencesInput']['updates'] },
      }),
    )
  },
  async listBackups() {
    return envelopeData<{ items: Array<Record<string, unknown>> }>(await api.GET('/api/v1/ops/backups'))
  },
  async createBackup(backupId?: string, notes = '') {
    return envelopeData<Record<string, unknown>>(
      await api.POST('/api/v1/ops/backups', { body: { backup_id: backupId ?? null, notes } }),
    )
  },
  async verifyBackup(backupId: string) {
    return envelopeData<Record<string, unknown>>(
      await api.POST('/api/v1/ops/backups/{backup_id}/verify', { params: { path: { backup_id: backupId } } }),
    )
  },
  async restoreTestBackup(backupId: string) {
    return envelopeData<Record<string, unknown>>(
      await api.POST('/api/v1/ops/backups/{backup_id}/restore-test', { params: { path: { backup_id: backupId } } }),
    )
  },
  async getStorageReport() {
    return envelopeData<Record<string, unknown>>(await api.GET('/api/v1/ops/storage'))
  },
  async runRetentionCleanup(confirm = false, minAgeSeconds = 0) {
    return envelopeData<Record<string, unknown>>(
      await api.POST('/api/v1/ops/retention', { body: { confirm, min_age_seconds: minAgeSeconds } }),
    )
  },
  async revokeAllSessions() {
    return envelopeData<{ revoked_sessions: number }>(await api.POST('/api/v1/auth/revoke-all'))
  },
  async getModelOverview() {
    return envelopeData<{
      endpoints: Array<Record<string, unknown>>
      profiles: Array<Record<string, unknown>>
      roles: Record<string, Record<string, unknown>>
      recent_usage: Array<Record<string, unknown>>
      hardware: Record<string, unknown>
    }>(await api.GET('/api/v1/models/overview'))
  },
  async saveModelEndpoint(body: Schema['ModelEndpointInput']) {
    return envelopeData<Record<string, unknown>>(await api.POST('/api/v1/models/endpoints', { body }))
  },
  async deleteModelEndpoint(endpointId: string) {
    return envelopeData<Record<string, unknown>>(
      await api.DELETE('/api/v1/models/endpoints/{endpoint_id}', { params: { path: { endpoint_id: endpointId } } }),
    )
  },
  async testModelEndpoint(endpointId: string) {
    return envelopeData<{ endpoint: Record<string, unknown>; discovered_models: Array<Record<string, unknown>> }>(
      await api.POST('/api/v1/models/endpoints/{endpoint_id}/test', { params: { path: { endpoint_id: endpointId } } }),
    )
  },
  async saveModelProfile(body: Schema['ModelProfileInput']) {
    return envelopeData<Record<string, unknown>>(await api.POST('/api/v1/models/profiles', { body }))
  },
  async probeModelProfile(profileId: string, body: Schema['ModelProbeInput'] = { include_image_probe: true, include_tool_probe: true }) {
    return envelopeData<{ profile: Record<string, unknown>; probe: Record<string, unknown> }>(
      await api.POST('/api/v1/models/profiles/{profile_id}/probe', {
        params: { path: { profile_id: profileId } },
        body,
      }),
    )
  },
  async assignModelRole(body: Schema['ModelRoleAssignInput']) {
    return envelopeData<Record<string, unknown>>(await api.POST('/api/v1/models/roles', { body }))
  },
}
