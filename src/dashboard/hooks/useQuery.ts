import { useState, useEffect, useRef } from 'react'

/**
 * Generic async data-fetching hook for IndexedDB queries.
 * Re-runs whenever `deps` change.
 */
export function useQuery<T>(
  fetcher: () => Promise<T>,
  deps: unknown[] = []
): { data: T | null; loading: boolean; error: Error | null; refetch: () => void } {
  const [data, setData]       = useState<T | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError]     = useState<Error | null>(null)
  const counter = useRef(0)

  function run() {
    setLoading(true)
    setError(null)
    const id = ++counter.current
    fetcher()
      .then((result) => {
        if (id === counter.current) {
          setData(result)
          setLoading(false)
        }
      })
      .catch((err: unknown) => {
        if (id === counter.current) {
          setError(err instanceof Error ? err : new Error(String(err)))
          setLoading(false)
        }
      })
  }

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(run, deps)

  return { data, loading, error, refetch: run }
}
