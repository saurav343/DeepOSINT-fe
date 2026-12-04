import { useSyncExternalStore } from 'react'
import { useQuery } from '@tanstack/react-query'
import { api, payload, session, type Schema } from './api'

export const useSession = () => useSyncExternalStore(session.subscribe, session.get)
export function useCapabilities() {
  const signedIn = useSession()
  return useQuery({
    queryKey: ['capabilities'], enabled: signedIn, refetchInterval: 30_000,
    queryFn: async ({ signal }) => {
      const data = payload(await api.GET('/api/v1/capabilities', { signal }))
      if (!data.features || typeof data.features !== 'object' || Array.isArray(data.features)) {
        throw new Error('The gateway returned invalid capabilities.')
      }
      return data.features
    },
  })
}

export function availability(feature?: Schema['Capability']) {
  if (!feature || feature.implemented !== true) return 'Not implemented'
  if (feature.health === 'blocked') return 'Blocked'
  if (feature.configured !== true) return feature.health === 'disabled' ? 'Disabled' : 'Not configured'
  if (feature.permitted !== true) return 'Permission denied'
  if (feature.health === 'ready' || feature.health === 'available') return 'Available'
  if (feature.health === 'degraded') return 'Degraded'
  if (feature.health === 'disabled') return 'Disabled'
  return 'Unavailable'
}
