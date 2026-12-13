// Ethora.com platform, copyright: Dappros Ltd (c) 2026, all rights reserved
//
// Shown above the Web Index and Documents lists when some items wait to be
// indexed. On a server that sells plans, an App on the Free plan is told why
// (its daily indexing allowance spreads a large site over several days, and
// its jobs queue behind paid Apps') and offered an upgrade; everyone else sees
// a short "will be indexed shortly" line.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { httpGetAppAiSettings } from '../http';
import { useTranslation } from '../i18n/useTranslation';
import { useAppStore } from '../store/useAppStore';

const planCache = new Map<string, { gated: boolean; plan: string } | null>();

export function IndexingNotice({ appId, pending, kind }: { appId: string; pending: number; kind: 'pages' | 'documents' }) {
  const { t } = useTranslation();
  const billingEnabled = useAppStore((s) => s.billingEnabled);
  const [access, setAccess] = useState<{ gated: boolean; plan: string } | null>(planCache.get(appId) ?? null);

  useEffect(() => {
    if (!appId || !pending || planCache.has(appId)) return;
    let alive = true;
    httpGetAppAiSettings(appId)
      .then((r) => {
        const a = { gated: Boolean(r.data.result.access?.gated), plan: String(r.data.result.access?.plan || 'free') };
        planCache.set(appId, a);
        if (alive) setAccess(a);
      })
      .catch(() => planCache.set(appId, null));
    return () => {
      alive = false;
    };
  }, [appId, pending]);

  if (!pending) return null;
  const upsell = billingEnabled && access?.gated && access.plan === 'free';
  const count = t(kind === 'pages' ? 'indexingNotice.pages' : 'indexingNotice.documents').replace('{n}', String(pending));
  return (
    <div
      className={`rounded-lg border px-3 py-2 text-xs ${upsell ? 'border-amber-300 bg-amber-50 text-amber-900' : 'border-gray-200 bg-gray-50 text-gray-700'}`}
      data-testid="indexing-notice"
    >
      {upsell ? (
        <>
          <span className="font-semibold">{t('indexingNotice.scheduledTitle').replace('{count}', count)}</span>{' '}
          {t('indexingNotice.freeExplain')}{' '}
          <Link to="/app/admin/billing" className="font-semibold underline" data-testid="indexing-notice-upgrade">
            {t('indexingNotice.upgrade')}
          </Link>
        </>
      ) : (
        t('indexingNotice.soon').replace('{count}', count)
      )}
    </div>
  );
}
