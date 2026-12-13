export type StreamEvent<T> = { id: string; sequence: number; value: T }
export type StreamSource<T> = (afterSequence: number, signal: AbortSignal) => AsyncIterable<StreamEvent<T>>
export type StreamOptions<T> = {
  source: StreamSource<T>
  snapshot: (signal: AbortSignal) => Promise<number>
  apply: (event: StreamEvent<T>) => void
  fallback: (error: unknown) => void
  signal: AbortSignal
  cursor: number
  delay?: (milliseconds: number, signal: AbortSignal) => Promise<void>
}

function wait(milliseconds: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal.aborted) { reject(signal.reason); return }
    const stop = () => { clearTimeout(timer); reject(signal.reason) }
    const timer = setTimeout(() => { signal.removeEventListener('abort', stop); resolve() }, milliseconds)
    signal.addEventListener('abort', stop, { once: true })
  })
}

export async function followEvents<T>({ source, snapshot, apply, fallback, signal, cursor, delay = wait }: StreamOptions<T>) {
  const recent = new Map<string, number>()
  for (let attempt = 0; attempt < 4 && !signal.aborted; attempt++) {
    try {
      for await (const event of source(cursor, signal)) {
        if (signal.aborted) return
        if (!Number.isSafeInteger(event.sequence) || !event.id) throw new Error('Invalid event envelope.')
        if (event.sequence <= cursor || recent.has(event.id)) continue
        if (event.sequence !== cursor + 1) {
          const reconciled = await snapshot(signal)
          if (!Number.isSafeInteger(reconciled) || reconciled < cursor) throw new Error('Invalid snapshot position.')
          cursor = reconciled
          if (event.sequence <= cursor) continue
          if (event.sequence !== cursor + 1) throw new Error('Stream sequence gap.')
        }
        if (signal.aborted) return
        apply(event)
        cursor = event.sequence
        recent.set(event.id, cursor)
        if (recent.size > 256) recent.delete(recent.keys().next().value!)
      }
      throw new Error('Event connection closed.')
    } catch (error) {
      if (signal.aborted) return
      if (attempt === 3) { fallback(error); return }
      try { await delay(500 * 2 ** attempt, signal) }
      catch (failure) { if (!signal.aborted) fallback(failure); return }
    }
  }
}

export function parseEventJson<T>(text: string, decode: (value: unknown) => T): StreamEvent<T> {
  if (text.length > 256_000) throw new Error('Event exceeds the payload limit.')
  const raw: unknown = JSON.parse(text)
  if (!raw || typeof raw !== 'object' || !('id' in raw) || typeof raw.id !== 'string' || !raw.id ||
      !('sequence' in raw) || typeof raw.sequence !== 'number' || !Number.isSafeInteger(raw.sequence) || raw.sequence < 0 || !('value' in raw)) {
    throw new Error('Invalid event envelope.')
  }
  return { id: raw.id, sequence: raw.sequence, value: decode(raw.value) }
}

export async function* readEventFrames<T>(
  chunks: AsyncIterable<string>,
  decode: (value: unknown) => T,
  signal: AbortSignal,
): AsyncGenerator<StreamEvent<T>> {
  let buffer = ''
  let data: string[] = []
  let payloadSize = 0
  for await (const chunk of chunks) {
    if (signal.aborted) return
    buffer += chunk
    let newline = buffer.indexOf('\n')
    while (newline >= 0) {
      const line = buffer.slice(0, newline).replace(/\r$/, '')
      buffer = buffer.slice(newline + 1)
      if (line === '') {
        if (data.length) yield parseEventJson(data.join('\n'), decode)
        data = []
        payloadSize = 0
      } else if (line === 'data' || line.startsWith('data:')) {
        const value = line.slice(5).replace(/^ /, '')
        payloadSize += value.length + 1
        if (payloadSize > 256_000) throw new Error('Event exceeds the payload limit.')
        data.push(value)
      }
      if (signal.aborted) return
      newline = buffer.indexOf('\n')
    }
    if (buffer.length > 256_000) throw new Error('Event line exceeds the payload limit.')
  }
}
