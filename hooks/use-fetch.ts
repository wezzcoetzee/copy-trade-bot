"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

/**
 * Runs `request` on mount, whenever it changes, and every `pollInterval` ms, then passes the
 * result to `apply`. `request` must not set state; `apply` does, only from the promise callback
 * and only while the effect is still current, so a stale or unmounted response is dropped.
 * Returns a `refetch` for callers that reload on demand.
 */
export function usePolledRequest<R>(
  request: () => Promise<R>,
  apply: (result: R) => void,
  pollInterval?: number
): () => Promise<void> {
  useEffect(() => {
    let active = true;
    const run = () =>
      request().then((result) => {
        if (active) apply(result);
      });

    run();
    const interval = pollInterval ? setInterval(run, pollInterval) : undefined;
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [request, apply, pollInterval]);

  return useCallback(async () => apply(await request()), [request, apply]);
}

type Fetched<T> = { ok: true; data: T } | { ok: false };

interface UseFetchOptions<T> {
  url: string;
  pollInterval?: number;
  errorMessage?: string;
  transform?: (data: unknown) => T;
}

interface UseFetchResult<T> {
  data: T | null;
  loading: boolean;
  refetch: () => Promise<void>;
}

export function useFetch<T>({
  url,
  pollInterval,
  errorMessage = "Failed to fetch data",
  transform,
}: UseFetchOptions<T>): UseFetchResult<T> {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const initialFetch = useRef(true);
  const transformRef = useRef(transform);

  // Declared before usePolledRequest so its effect runs first and requests see the latest transform.
  useEffect(() => {
    transformRef.current = transform;
  }, [transform]);

  const request = useCallback(async (): Promise<Fetched<T>> => {
    try {
      const response = await fetch(url);
      if (!response.ok) return { ok: false };
      const json = await response.json();
      return { ok: true, data: transformRef.current ? transformRef.current(json) : json };
    } catch (error) {
      console.error(errorMessage, error);
      if (initialFetch.current) {
        toast.error(errorMessage);
      }
      return { ok: false };
    } finally {
      initialFetch.current = false;
    }
  }, [url, errorMessage]);

  const apply = useCallback((result: Fetched<T>) => {
    if (result.ok) setData(result.data);
    setLoading(false);
  }, []);

  const refetch = usePolledRequest(request, apply, pollInterval);

  return { data, loading, refetch };
}

interface UseMultiFetchOptions {
  fetchers: Record<string, string>;
  pollInterval?: number;
  errorMessage?: string;
}

interface UseMultiFetchResult<T> {
  data: T;
  loading: boolean;
  refetch: () => Promise<void>;
}

export function useMultiFetch<T>({
  fetchers,
  pollInterval,
  errorMessage = "Failed to fetch data",
}: UseMultiFetchOptions): UseMultiFetchResult<T> {
  const [data, setData] = useState<T>({} as T);
  const [loading, setLoading] = useState(true);
  const initialFetch = useRef(true);

  const entries = Object.entries(fetchers);
  const stableKey = entries.map(([k, v]) => `${k}:${v}`).join("|");

  const request = useCallback(async (): Promise<Fetched<T>> => {
    try {
      const responses = await Promise.all(
        entries.map(([, url]) => fetch(url))
      );

      const result = {} as Record<string, unknown>;
      await Promise.all(
        responses.map(async (res, i) => {
          if (res.ok) {
            result[entries[i][0]] = await res.json();
          }
        })
      );

      return { ok: true, data: result as T };
    } catch (error) {
      console.error(errorMessage, error);
      if (initialFetch.current) {
        toast.error(errorMessage);
      }
      return { ok: false };
    } finally {
      initialFetch.current = false;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stableKey, errorMessage]);

  const apply = useCallback((result: Fetched<T>) => {
    if (result.ok) setData(result.data);
    setLoading(false);
  }, []);

  const refetch = usePolledRequest(request, apply, pollInterval);

  return { data, loading, refetch };
}
