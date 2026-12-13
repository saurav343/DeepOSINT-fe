import { api, payload, type Schema } from './api'

export type Conversation = {
  id: string
  title: string
  dataset_id: string
  revision: number
  archived: boolean
  approved_origins: string[]
  pages_remaining: number
}

export type Turn = {
  id: string
  revision: number
  operation: 'note' | 'research' | 'export' | 'agent'
  state: string
  job_id: string | null
  origins: string[]
  objective: Schema['MiningObjective'] | null
}

type CursorPage<T> = { items: T[]; next_cursor: number; has_more: boolean }
type Message = { sequence: number; role: 'user' | 'assistant'; content: string; refs: { dataset_id?: string; exports?: boolean } }
type Event = { sequence: number; kind: string }
type Attachment = { id: string; kind: string; label: string; seeds: string[] }

export const conversationApi = {
  async list(offset = 0) {
    return payload(await api.GET('/api/v1/conversations', { params: { query: { offset, limit: 20 } } })) as
      { items: Conversation[]; next_offset: number | null }
  },
  async create(title: string) {
    return payload(await api.POST('/api/v1/conversations', { body: { title } })) as Conversation
  },
  async get(id: string) {
    return payload(await api.GET('/api/v1/conversations/{conversation_id}', { params: { path: { conversation_id: id } } })) as Conversation & { turns: Turn[] }
  },
  async messages(id: string, after = 0) {
    return payload(await api.GET('/api/v1/conversations/{conversation_id}/messages', {
      params: { path: { conversation_id: id }, query: { after } },
    })) as CursorPage<Message>
  },
  async events(id: string, after = 0) {
    return payload(await api.GET('/api/v1/conversations/{conversation_id}/events', {
      params: { path: { conversation_id: id }, query: { after } },
    })) as CursorPage<Event>
  },
  async submit(id: string, body: Schema['ConversationTurn'], key: string) {
    return payload(await api.POST('/api/v1/conversations/{conversation_id}/turns', {
      params: { path: { conversation_id: id }, header: { 'Idempotency-Key': key } }, body,
    })) as Turn
  },
  async approve(id: string, turn: Turn, origins: string[]) {
    return payload(await api.POST('/api/v1/conversations/{conversation_id}/turns/{turn_id}/approve', {
      params: { path: { conversation_id: id, turn_id: turn.id } }, body: { revision: turn.revision, origins },
    }))
  },
  async cancel(id: string, turn: Turn) {
    return payload(await api.POST('/api/v1/conversations/{conversation_id}/turns/{turn_id}/cancel', {
      params: { path: { conversation_id: id, turn_id: turn.id } },
    }))
  },
  async attach(id: string, body: Schema['ConversationAttachment']) {
    return payload(await api.POST('/api/v1/conversations/{conversation_id}/attachments', {
      params: { path: { conversation_id: id } }, body,
    })) as Attachment
  },
  async attachments(id: string) {
    return payload(await api.GET('/api/v1/conversations/{conversation_id}/attachments', {
      params: { path: { conversation_id: id } },
    })) as { items: Attachment[] }
  },
  async agentCapability() {
    return payload(await api.GET('/api/v1/conversations/agent-capability'))
  },
  async attachSavedHtml(id: string, body: Schema['AgentSourceInput']) {
    return payload(await api.POST('/api/v1/conversations/{conversation_id}/agent-sources', {
      params: { path: { conversation_id: id } }, body,
    }))
  },
  async submitAgent(id: string, body: Schema['SavedHtmlRunInput'], key: string) {
    return payload(await api.POST('/api/v1/conversations/{conversation_id}/agent-runs', {
      params: { path: { conversation_id: id }, header: { 'Idempotency-Key': key } }, body,
    }))
  },
  async agentRun(id: string, turnId: string) {
    return payload(await api.GET('/api/v1/conversations/{conversation_id}/agent-runs/{turn_id}', {
      params: { path: { conversation_id: id, turn_id: turnId } },
    }))
  },
  async reviewAgent(id: string, turnId: string, body: Schema['AgentReviewInput']) {
    return payload(await api.POST('/api/v1/conversations/{conversation_id}/agent-runs/{turn_id}/review', {
      params: { path: { conversation_id: id, turn_id: turnId } }, body,
    }))
  },
}
