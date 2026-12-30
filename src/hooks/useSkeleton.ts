import { useEffect, useState } from 'react';

/** Skeleton curto ao trocar de aba (sensação de carregamento do app). */
export function useSkeleton(dep: unknown, ms = 350): boolean {
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    setLoading(true);
    const id = window.setTimeout(() => setLoading(false), ms);
    return () => window.clearTimeout(id);
  }, [dep, ms]);
  return loading;
}
