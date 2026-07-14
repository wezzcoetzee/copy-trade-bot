"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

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
  transformRef.current = transform;

  const refetch = useCallback(async () => {
    try {
      const response = await fetch(url);
      if (response.ok) {
        const json = await response.json();
        setData(transformRef.current ? transformRef.current(json) : json);
      }
    } catch (error) {
      console.error(errorMessage, error);
      if (initialFetch.current) {
        toast.error(errorMessage);
      }
    } finally {
      setLoading(false);
      initialFetch.current = false;
    }
  }, [url, errorMessage]);

  useEffect(() => {
    refetch();

    if (pollInterval) {
      const interval = setInterval(refetch, pollInterval);
      return () => clearInterval(interval);
    }
  }, [refetch, pollInterval]);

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

  const refetch = useCallback(async () => {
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

      setData(result as T);
    } catch (error) {
      console.error(errorMessage, error);
      if (initialFetch.current) {
        toast.error(errorMessage);
      }
    } finally {
      setLoading(false);
      initialFetch.current = false;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stableKey, errorMessage]);

  useEffect(() => {
    refetch();

    if (pollInterval) {
      const interval = setInterval(refetch, pollInterval);
      return () => clearInterval(interval);
    }
  }, [refetch, pollInterval]);

  return { data, loading, refetch };
}
