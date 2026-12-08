import { useEffect, useState } from 'react';
import { actionLoadOwnedApps } from '../actions';
import { FlowSubmission, httpGetAgent, httpListBotInstances, httpListFlowSubmissions } from '../http';
import { ModelAgent } from '../models';
import { useAppStore } from '../store/useAppStore';
import { isOwnAgent } from '../utils/agentOwnership';

const PER_AGENT_LIMIT = 50;

export interface AppRequest extends FlowSubmission {
  agentId: string;
}

// Completed flow submissions ("requests": bookings, contact forms) of the
// App's assistants, limited to this App's rooms. Read through each agent's
// own submissions endpoint, and only for agents the viewer owns. Any other one
// is skipped, and counted in `skipped` only when it has flows (or cannot be
// looked at), so the platform's default assistant, which every App gets and
// which has no flows, does not raise the note.
export function useAppRequests(appId?: string) {
  const [items, setItems] = useState<AppRequest[]>([]);
  const [loading, setLoading] = useState(false);
  const [skipped, setSkipped] = useState(0);
  const [capped, setCapped] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!appId) return;
    let cancelled = false;
    setLoading(true);
    (async () => {
      try {
        const { data } = await httpListBotInstances({ appId });
        const agentIds = [...new Set(((data?.items || []) as { agentId?: string }[]).map((b) => b.agentId).filter(Boolean) as string[])];
        if (!useAppStore.getState().ownedApps.length) await actionLoadOwnedApps().catch(() => {});
        const agents = await Promise.all(
          agentIds.map((id) =>
            httpGetAgent(id).then(
              ({ data }) => (data?.agent || null) as ModelAgent | null,
              () => null
            )
          )
        );
        if (cancelled) return;
        const { currentUser, ownedApps } = useAppStore.getState();
        const appIds = ownedApps.map((a) => String(a._id));
        const ownIds = agentIds.filter((_, i) => isOwnAgent(agents[i], currentUser?._id, appIds));
        const results = await Promise.allSettled(ownIds.map((id) => httpListFlowSubmissions(id, { limit: PER_AGENT_LIMIT })));
        if (cancelled) return;
        const unread = agentIds.filter((id, i) => {
          const own = ownIds.indexOf(id);
          if (own >= 0 && results[own].status === 'fulfilled') return false;
          const agent = agents[i] as (ModelAgent & { flows?: unknown[] }) | null;
          return !agent || (agent.flows || []).length > 0;
        }).length;
        let hitCap = false;
        const all: AppRequest[] = [];
        results.forEach((r, i) => {
          if (r.status !== 'fulfilled') return;
          const list = r.value.data?.items || [];
          if ((r.value.data?.total || 0) > list.length) hitCap = true;
          for (const s of list) if (String(s.room || '').startsWith(`${appId}_`)) all.push({ ...s, agentId: ownIds[i] });
        });
        all.sort((a, b) => String(b.completedAt || '').localeCompare(String(a.completedAt || '')));
        setItems(all);
        setSkipped(unread);
        setCapped(hitCap);
      } catch {
        if (!cancelled) setItems([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [appId, reloadKey]);

  return { items, loading, skipped, capped, reload: () => setReloadKey((k) => k + 1) };
}
