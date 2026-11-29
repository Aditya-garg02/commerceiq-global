import {
  useMutation,
  useQuery,
  useQueryClient,
  queryOptions,
  type QueryClient,
} from '@tanstack/react-query'
import { request, sendJson } from '@/lib/api'

export type User = { id: string; email: string; name: string; role: 'admin' | 'analyst' | 'guest' }
export type Session = { user: User | null; needs_setup: boolean; demo_available?: boolean }
export const sessionQuery = queryOptions({
  queryKey: ['workspace-session'],
  queryFn: ({ signal }) => request<Session>('/api/auth/session', signal),
  staleTime: 30_000,
})
export function useSession() {
  return useQuery(sessionQuery)
}

export function updateSession(cache: QueryClient, session: Session) {
  const demo = cache.getQueryData<Session>(sessionQuery.queryKey)?.demo_available
  cache.removeQueries({ predicate: (query) => query.queryKey[0] !== sessionQuery.queryKey[0] })
  cache.getMutationCache().clear()
  cache.setQueryData(sessionQuery.queryKey, { demo_available: demo, ...session })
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
