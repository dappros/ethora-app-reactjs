import { useEffect, useState } from 'react';
import { httpGetAgentKnowledge, httpGetAgentProductsStatus } from '../http';

// How much the agent knows: Web Index pages, Docs Index documents and
// catalogue products. null while unknown. Products are read with the
// manager-only status call; for anyone else it fails and counts as none.
export function useAgentKnowledgeCount(agentId?: string | null, refreshKey?: unknown): number | null {
  const [count, setCount] = useState<number | null>(null);

  useEffect(() => {
    if (!agentId) {
      setCount(null);
      return;
    }
    let cancelled = false;
    Promise.all([
      httpGetAgentKnowledge(agentId).then((r) => r.data).catch(() => null),
      httpGetAgentProductsStatus(agentId).then((r) => r.data?.total).catch(() => null),
    ]).then(([d, products]) => {
      if (cancelled) return;
      const sources = typeof d?.pages === 'number' && typeof d?.docs === 'number' ? d.pages + d.docs : null;
      const items = typeof products === 'number' ? products : 0;
      setCount(sources === null && !items ? null : (sources || 0) + items);
    });
    return () => {
      cancelled = true;
    };
  }, [agentId, refreshKey]);

  return count;
}
