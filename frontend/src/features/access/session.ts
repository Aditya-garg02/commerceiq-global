import {
  useMutation,
  useQuery,
  useQueryClient,
  queryOptions,
  type QueryClient,
} from '@tanstack/react-query'
import { request, sendJson } from '@/lib/api'

export type User = { id: string; email: string; name: string; role: 'admin' | 'analyst' }
export type Session = { user: User | null; needs_setup: boolean }
export const sessionQuery = queryOptions({
  queryKey: ['workspace-session'],
  queryFn: ({ signal }) => request<Session>('/api/auth/session', signal),
  staleTime: 30_000,
})
export function useSession() {
  return useQuery(sessionQuery)
}

export function updateSession(cache: QueryClient, session: Session) {
  cache.removeQueries({ predicate: (query) => query.queryKey[0] !== sessionQuery.queryKey[0] })
  cache.getMutationCache().clear()
  cache.setQueryData(sessionQuery.queryKey, session)
}

export function useEndSession() {
  const cache = useQueryClient()
  return useMutation({
    mutationFn: () => sendJson<void>('/api/auth/logout'),
    onSuccess: () => {
      updateSession(cache, {
        user: null,
        needs_setup: false,
      })
    },
  })
}
