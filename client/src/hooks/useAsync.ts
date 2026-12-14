import { useCallback, useEffect, useRef, useState, type DependencyList } from 'react';
import { ApiError } from '../core/http/ApiError';

interface AsyncState<T> {
  data: T | null;
  error: string | null;
  loading: boolean;
}

/**
 * Runs an async loader on mount and whenever `deps` change.
 * Stale responses are discarded; `reload(true)` refreshes without flashing a loading state.
 */
export function useAsync<T>(loader: () => Promise<T>, deps: DependencyList) {
  const loaderRef = useRef(loader);
  useEffect(() => {
    loaderRef.current = loader;
  });
  const requestId = useRef(0);
  const [state, setState] = useState<AsyncState<T>>({ data: null, error: null, loading: true });

  const reload = useCallback(async (silent = false) => {
    const id = ++requestId.current;
    if (!silent) setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const data = await loaderRef.current();
      if (id === requestId.current) setState({ data, error: null, loading: false });
    } catch (err) {
      if (id === requestId.current) {
        setState((s) => ({ ...s, error: ApiError.messageOf(err, 'Failed to load'), loading: false }));
      }
    }
  }, []);

  useEffect(() => {
    void reload();
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps

  const setData = useCallback((data: T) => setState((s) => ({ ...s, data })), []);
  return { ...state, reload, setData };
}
