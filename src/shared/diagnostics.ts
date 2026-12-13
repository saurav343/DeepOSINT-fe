export function formatDuration(seconds: number | null | undefined): string {
  if (seconds == null || Number.isNaN(seconds)) return 'Unknown'
  if (seconds === 0) return '0 ms'
  if (seconds > 0 && seconds < 1) {
    return `${Math.max(1, Math.round(seconds * 1000))} ms`
  }
  if (seconds < 60) {
    return `${seconds.toFixed(2)} s`
  }
  return `${Math.round(seconds)} s`
}

const FAILURE_CODE_LABELS: Record<string, string> = {
  robots_authorization_unavailable: 'Robots authorization unavailable (fail-closed)',
  robots_disallowed: 'Disallowed by robots.txt',
  unauthorized_origin: 'Unauthorized origin outside approved scope',
  unauthorized_redirect: 'Redirect to unapproved origin',
  redirect_limit: 'Redirect limit or loop reached',
  private_or_disallowed_ip: 'Blocked private or non-public IP address',
  dns_resolution_failed: 'DNS resolution failed',
  tls_verification_failed: 'TLS verification failed',
  http_rejected: 'HTTP request rejected by target',
  timeout: 'Request or admission timeout',
  resource_denied: 'Resource admission threshold denied',
  extraction_failed: 'Content extraction failed',
  browser_unavailable: 'Isolated browser unavailable',
  provider_disabled: 'Acquisition provider disabled',
  lease_expired: 'Task lease expired',
  response_rejected: 'Response rejected by validation policy',
  transport_failure: 'HTTP transport failure',
  invalid_url: 'Invalid URL',
  acquisition_failed: 'Acquisition failed',
}

export function failureCodeLabel(code: string | null | undefined): string {
  if (!code) return 'Unknown failure'
  return FAILURE_CODE_LABELS[code] ?? code.replaceAll('_', ' ')
}

const WORKSPACE_STAGE_LABELS: Record<string, string> = {
  acquisition_blocked: 'Acquisition blocked',
  acquisition_failed: 'Acquisition failed',
  acquired: 'Acquired',
  extracted: 'Extracted',
  crawling: 'Acquiring pages',
  extraction_pending: 'Queued for extraction',
  extracting: 'Extracting records',
  awaiting_approval: 'Awaiting source approval',
}

export function workspaceStageLabel(stage: string): string {
  return WORKSPACE_STAGE_LABELS[stage] ?? stage
}
