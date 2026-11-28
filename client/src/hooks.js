import { useCallback, useEffect, useRef, useState } from 'react';
import api, { errorMessage } from './api';

/** GET a resource. Stale responses are discarded, so fast typing never shows old results. */
export function useApi(url, params) {
  const [state, setState] = useState({ data: null, error: null, loading: true, url: null });
  const key = JSON.stringify(params || {});
  const latest = useRef(0);

  const load = useCallback(async () => {
    if (!url) return;
    const id = ++latest.current;
    setState((s) => ({ ...s, loading: true }));
    try {
      const { data } = await api.get(url, { params: JSON.parse(key) });
      if (id === latest.current) setState({ data, error: null, loading: false, url });
    } catch (e) {
      if (id === latest.current) {
        setState((s) => ({ data: s.url === url ? s.data : null, error: errorMessage(e), loading: false, url }));
      }
    }
  }, [url, key]);

  useEffect(() => { load(); }, [load]);
  // Never hand back data that belongs to a different URL.
  return { data: state.url === url ? state.data : null, error: state.error, loading: state.loading, reload: load };
}

export function useDebounce(value, ms = 300) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return debounced;
}
