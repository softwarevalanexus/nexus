import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

/**
 * State persisted in localStorage, scoped per signed-in user so each person
 * keeps their own sidebar layout across sessions. Reads after hydration to
 * avoid SSR mismatches.
 */
export function usePersistentState<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(initial);
  const storageKey = useRef<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    supabase.auth.getUser().then(({ data }) => {
      if (cancelled) return;
      const k = `sv:${data.user?.id ?? "guest"}:${key}`;
      storageKey.current = k;
      try {
        const raw = localStorage.getItem(k);
        if (raw != null) setValue(JSON.parse(raw) as T);
      } catch { /* ignore corrupt values */ }
    });
    return () => { cancelled = true; };
  }, [key]);

  const set = (next: T | ((prev: T) => T)) => {
    setValue((prev) => {
      const v = typeof next === "function" ? (next as (p: T) => T)(prev) : next;
      if (storageKey.current) {
        try { localStorage.setItem(storageKey.current, JSON.stringify(v)); } catch { /* quota */ }
      }
      return v;
    });
  };
  return [value, set] as const;
}
