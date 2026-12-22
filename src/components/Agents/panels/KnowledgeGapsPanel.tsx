import { useCallback, useEffect, useState } from 'react';
import { toast } from 'react-toastify';
import { Link } from 'react-router-dom';
import classNames from 'classnames';
import { httpAskCommunity, httpListKnowledgeGaps, httpRecheckKnowledgeGaps, httpSetKnowledgeGapStatus, KnowledgeGap, KnowledgeGapStatus } from '../../../http';
import { useTranslation } from '../../../i18n/useTranslation';
import { ModelAgent } from '../../../models';
import { apiError } from '../../../utils/apiError';
import { useAppStore } from '../../../store/useAppStore';
import { dateLocale } from '../../../utils/dateLocale';

// A question asked this many times is worth sending to the community.
const SUGGEST_ASKED = 3;

const fmtDate = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString(dateLocale(), { day: 'numeric', month: 'short', year: 'numeric' }) : '');

// Questions people asked the agent that its knowledge did not answer (or
// answered only partly), grouped by meaning, most asked first. The owner adds
// a page or document that answers them, then checks again; or dismisses the
// ones that do not matter.
export const KnowledgeGapsPanel: React.FC<{ agent: ModelAgent; isDisabled?: boolean }> = ({ agent, isDisabled = false }) => {
  const { t } = useTranslation();
  const [status, setStatus] = useState<KnowledgeGapStatus>('open');
  const [gaps, setGaps] = useState<KnowledgeGap[]>([]);
  const [counts, setCounts] = useState<Record<KnowledgeGapStatus, number>>({ open: 0, dismissed: 0, resolved: 0 });
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [rechecking, setRechecking] = useState(false);
  const [expanded, setExpanded] = useState<number | null>(null);
  const [limited, setLimited] = useState<{ visible: number; hidden: number } | null>(null);
  // Set when the agent's App has its community on (most Apps do not).
  const [community, setCommunity] = useState<{ enabled: boolean; answering: boolean } | null>(null);
  const billingEnabled = useAppStore((s) => s.billingEnabled);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await httpListKnowledgeGaps(agent.id, status);
      setGaps(data.gaps || []);
      setCounts(data.counts || { open: 0, dismissed: 0, resolved: 0 });
      setLimited(data.limited && data.limited.hidden > 0 ? data.limited : null);
      setCommunity(data.community?.enabled ? data.community : null);
    } catch (e) {
      toast.error(`${t('agentQuality.loadFailed')} ${apiError(e).message}`);
    } finally {
      setLoading(false);
    }
  }, [agent.id, status, t]);

  useEffect(() => {
    void load();
  }, [load]);

  const setGap = async (gap: KnowledgeGap, next: KnowledgeGapStatus) => {
    setBusyId(gap.id);
    try {
      await httpSetKnowledgeGapStatus(agent.id, gap.id, next);
      await load();
    } catch (e) {
      toast.error(`${t('agentQuality.failed')} ${apiError(e).message}`);
    } finally {
      setBusyId(null);
    }
  };

  const ask = async (gap: KnowledgeGap) => {
    setBusyId(gap.id);
    try {
      const { data } = await httpAskCommunity(agent.id, gap.id);
      if (data.published) toast.success(t('agentQuality.askedPublished'));
      else if (data.already) toast.info(t('agentQuality.askedInCommunity'));
      else toast.info(t(data.reason === 'ALREADY_QUEUED' ? 'agentQuality.askedAlready' : 'agentQuality.askedQueued'));
      await load();
    } catch (e) {
      toast.error(`${t('agentQuality.failed')} ${apiError(e).message}`);
    } finally {
      setBusyId(null);
    }
  };

  const recheck = async () => {
    setRechecking(true);
    try {
      const { data } = await httpRecheckKnowledgeGaps(agent.id);
      toast.success(t('agentQuality.recheckDone').replace('{resolved}', String(data.resolved)).replace('{checked}', String(data.checked)));
      await load();
    } catch (e) {
      toast.error(`${t('agentQuality.failed')} ${apiError(e).message}`);
    } finally {
      setRechecking(false);
    }
  };

  const tabs: KnowledgeGapStatus[] = ['open', 'resolved', 'dismissed'];

  return (
    <div className="space-y-3 max-w-3xl" data-testid="knowledge-gaps">
      <p className="text-sm text-gray-600">{t('agentQuality.gapsIntro')}</p>
      {community && (
        <p className="text-xs text-gray-500" data-testid="knowledge-gaps-community-note">
          {t(community.answering ? 'agentQuality.communityNoteAnswering' : 'agentQuality.communityNote')}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {tabs.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setStatus(s)}
            className={classNames(
              'px-3 py-1 rounded-full text-xs border',
              status === s ? 'bg-brand-50 border-brand-200 text-brand-600 font-semibold' : 'border-gray-200 text-gray-600 hover:bg-gray-50',
            )}
          >
            {t(`agentQuality.status.${s}`)} ({counts[s] || 0})
          </button>
        ))}
        <div className="flex-1" />
        {!isDisabled && status === 'open' && counts.open > 0 && (
          <button
            type="button"
            onClick={recheck}
            disabled={rechecking}
            className="px-3 py-1.5 rounded bg-brand-500 text-white text-xs disabled:opacity-50"
            title={t('agentQuality.recheckHint')}
          >
            {rechecking ? t('agentQuality.rechecking') : t('agentQuality.recheck')}
          </button>
        )}
      </div>

      {loading ? (
        <p className="text-sm text-gray-400">{t('agentQuality.loading')}</p>
      ) : gaps.length === 0 ? (
        <p className="rounded border border-dashed p-4 text-sm text-gray-500" data-testid="knowledge-gaps-empty">
          {status === 'open' ? t('agentQuality.gapsEmpty') : t('agentQuality.gapsEmptyOther')}
        </p>
      ) : (
        <ul className="border rounded divide-y">
          {gaps.map((g) => {
            const others = g.examples.filter((e) => e.toLowerCase() !== g.question.toLowerCase());
            return (
              <li key={g.id} className="p-3 text-sm" data-testid={`knowledge-gap-${g.id}`}>
                <div className="flex flex-wrap items-start gap-2">
                  <div className="flex-1 min-w-[14rem]">
                    <div className="font-medium text-gray-800 break-words">{g.question}</div>
                    <div className="text-xs text-gray-500 mt-0.5">
                      <span
                        className={classNames(
                          'inline-block rounded px-1.5 py-0.5 me-2 text-[11px]',
                          g.coverage === 'no' ? 'bg-red-50 text-red-700' : 'bg-amber-50 text-amber-800',
                        )}
                      >
                        {g.coverage === 'no' ? t('agentQuality.notAnswered') : t('agentQuality.partlyAnswered')}
                      </span>
                      {(g.asked === 1 ? t('agentQuality.askedOnce') : t('agentQuality.askedTimes').replace('{n}', String(g.asked))).replace('{date}', fmtDate(g.lastAt))}
                      {others.length > 0 && (
                        <button type="button" className="ms-2 underline" onClick={() => setExpanded(expanded === g.id ? null : g.id)}>
                          {t('agentQuality.alsoAsked').replace('{n}', String(others.length))}
                        </button>
                      )}
                    </div>
                    {g.communityUrl && (
                      <div className="text-xs mt-1">
                        <a href={g.communityUrl} target="_blank" rel="noreferrer" className="text-brand-600 underline" data-testid="knowledge-gap-community-link">
                          {g.resolvedBy === 'community' ? t('agentQuality.answeredInCommunity') : t('agentQuality.askedInCommunity')}
                        </a>
                      </div>
                    )}
                    {g.status === 'resolved' && g.resolvedBy === 'community' && !g.communityUrl && (
                      <div className="text-xs mt-1 text-green-700">{t('agentQuality.answeredInCommunity')}</div>
                    )}
                    {community && g.status === 'open' && !g.communityUrl && g.asked >= SUGGEST_ASKED && (
                      <div className="text-xs mt-1 text-brand-600" data-testid="knowledge-gap-suggest">{t('agentQuality.suggestCommunity')}</div>
                    )}
                    {expanded === g.id && (
                      <ul className="mt-1 ms-3 list-disc text-xs text-gray-600">
                        {others.map((e) => (
                          <li key={e}>{e}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                  {!isDisabled && (
                    <div className="flex gap-2 text-xs">
                      {g.status === 'open' ? (
                        <>
                          {community && !g.communityUrl && (
                            <button
                              type="button"
                              disabled={busyId === g.id}
                              onClick={() => ask(g)}
                              className="px-2 py-1 rounded border border-brand-200 text-brand-600 hover:bg-brand-50"
                              data-testid="knowledge-gap-ask-community"
                              title={t('agentQuality.askCommunityHint')}
                            >
                              {t('agentQuality.askCommunity')}
                            </button>
                          )}
                          <button type="button" disabled={busyId === g.id} onClick={() => setGap(g, 'resolved')} className="px-2 py-1 rounded border hover:bg-gray-50">
                            {t('agentQuality.markFixed')}
                          </button>
                          <button type="button" disabled={busyId === g.id} onClick={() => setGap(g, 'dismissed')} className="px-2 py-1 rounded border text-gray-500 hover:bg-gray-50">
                            {t('agentQuality.dismiss')}
                          </button>
                        </>
                      ) : (
                        <button type="button" disabled={busyId === g.id} onClick={() => setGap(g, 'open')} className="px-2 py-1 rounded border hover:bg-gray-50">
                          {t('agentQuality.reopen')}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {limited && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900" data-testid="knowledge-gaps-limited">
          <span className="font-semibold">
            {(limited.hidden === 1 ? t('agentQuality.limitedOne') : t('agentQuality.limitedMany').replace('{n}', String(limited.hidden)))}
          </span>{' '}
          {t('agentQuality.limitedExplain').replace('{n}', String(limited.visible))}{' '}
          {billingEnabled ? (
            <Link to="/app/admin/billing" className="font-semibold underline" data-testid="knowledge-gaps-upgrade">
              {t('agentQuality.limitedUpgrade')}
            </Link>
          ) : (
            t('agentQuality.limitedPaid')
          )}
        </div>
      )}
      <p className="text-xs text-gray-400">{t('agentQuality.gapsPrivacy')}</p>
    </div>
  );
};
