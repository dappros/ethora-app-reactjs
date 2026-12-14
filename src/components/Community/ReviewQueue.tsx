import { useCallback, useEffect, useState } from 'react';
import { toast } from 'react-toastify';
import { CandidateMessage, CommunityCandidate, CommunityForum, CommunityTopic, communityApi } from '../../communityApi';
import { useTranslation } from '../../i18n/useTranslation';
import { apiError } from '../../utils/apiError';

export const btn = 'rounded-xl px-4 py-2 text-sm font-semibold disabled:opacity-50';
export const primary = `${btn} bg-brand-500 text-white hover:opacity-90`;
export const secondary = `${btn} border border-gray-300 text-gray-700 hover:bg-gray-100`;
export const field = 'w-full rounded-xl border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-brand-500';
export const labelClass = 'block text-sm font-semibold mb-1';

type Draft = Pick<CommunityCandidate, 'title' | 'question' | 'answer' | 'description' | 'forumNumber'> & { tags: string };

interface CardProps {
  appId: string;
  candidate: CommunityCandidate;
  forums: CommunityForum[];
  topics: CommunityTopic[];
  onDone: () => void;
}

function CandidateCard({ appId, candidate, forums, topics, onDone }: CardProps) {
  const { t } = useTranslation();
  const [c, setC] = useState(candidate);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [messages, setMessages] = useState<CandidateMessage[] | null>(null);
  const [merging, setMerging] = useState(false);
  const [busy, setBusy] = useState(false);
  const id = `candidate-${c._id}`;

  const act = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      toast.error(apiError(e).message);
    } finally {
      setBusy(false);
    }
  };

  const saveForum = (forumNumber: number | null) => act(async () => setC({ ...c, ...(await communityApi.saveCandidate(appId, c._id, { forumNumber })) }));
  const save = () =>
    act(async () => {
      if (!draft) return;
      const saved = await communityApi.saveCandidate(appId, c._id, { ...draft, tags: draft.tags.split(',').map((x) => x.trim()) as string[] });
      setC({ ...c, ...saved });
      setDraft(null);
    });
  const publish = () =>
    act(async () => {
      const r = await communityApi.publish(appId, c._id, c.blockers.length > 0);
      toast.success(
        <span>
          {t('community.review.published')}. <a className="underline" href={r.url} target="_blank" rel="noreferrer">{t('community.review.view')}</a>
        </span>
      );
      onDone();
    });
  const showSource = () => act(async () => setMessages(messages ? null : await communityApi.candidateMessages(appId, c._id)));

  const needsForum = c.kind === 'new' && !c.forumNumber;
  const tag = 'rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-700';

  return (
    <li className="rounded-2xl border border-gray-200 p-4" data-testid="community-candidate">
      <div className="mb-2 flex flex-wrap gap-2">
        <span className="rounded-full bg-brand-150 px-2 py-0.5 text-xs font-semibold text-brand-600">
          {c.kind === 'addition' ? t('community.review.addition').replace('{title}', c.target?.title || String(c.targetTopic)) : t('community.review.new')}
        </span>
        <span className={tag}>{t(c.sourceKind === 'assistant' ? 'community.review.fromAssistant' : c.sourceKind === 'gap' ? 'community.review.fromGap' : 'community.review.fromPublic')}</span>
        {c.gap ? (
          <span className="rounded-full bg-green-100 px-2 py-0.5 text-xs font-semibold text-green-800" data-testid="candidate-fills-gap">
            {t('community.review.fillsGap')}
          </span>
        ) : c.knowledge ? (
          <span className={c.knowledge === 'known' ? tag : 'rounded-full bg-green-50 px-2 py-0.5 text-xs text-green-800'} data-testid="candidate-knowledge">
            {t(`community.review.knowledge.${c.knowledge}`)}
          </span>
        ) : null}
        {c.askedCount > 1 && <span className={tag}>{t('community.review.asked').replace('{n}', String(c.askedCount))}</span>}
        <span className={c.answerBy === 'ai' || c.answerBy === 'none' ? 'rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-900 dark:bg-amber-950/60 dark:text-amber-200' : tag}>
          {t(`community.review.by.${c.answerBy}`)}
        </span>
      </div>

      {draft ? (
        <div className="grid gap-3">
          {(['title', 'question', 'answer', 'description', 'tags'] as const).map((k) => (
            <label key={k}>
              <span className={labelClass}>{t(`community.review.${k}`)}</span>
              {k === 'question' || k === 'answer' ? (
                <textarea className={field} rows={k === 'answer' ? 6 : 3} value={draft[k]} onChange={(e) => setDraft({ ...draft, [k]: e.target.value })} />
              ) : (
                <input className={field} value={draft[k]} onChange={(e) => setDraft({ ...draft, [k]: e.target.value })} />
              )}
            </label>
          ))}
          <div className="flex gap-2">
            <button type="button" className={primary} disabled={busy} onClick={save}>{t('community.save')}</button>
            <button type="button" className={secondary} disabled={busy} onClick={() => setDraft(null)}>{t('community.cancel')}</button>
          </div>
        </div>
      ) : (
        <>
          <h3 className="text-lg font-semibold">{c.title}</h3>
          {c.question && <p className="mt-1 whitespace-pre-wrap text-sm text-gray-700">{c.question}</p>}
          {c.answer && <div className="mt-3 whitespace-pre-wrap rounded-xl bg-gray-50 p-3 text-sm">{c.answer}</div>}
        </>
      )}

      {c.blockers.length > 0 && (
        <p role="alert" className="mt-3 rounded-xl bg-amber-100 p-3 text-sm text-amber-900 dark:bg-amber-950/60 dark:text-amber-200">
          {t('community.review.blocked').replace('{reasons}', c.blockers.join('. '))}
        </p>
      )}
      {c.removed && c.removed.length > 0 && (
        <p className="mt-3 text-sm text-gray-600">
          {t('community.review.removed')} {c.removed.map((r) => r.value).join(', ')}
        </p>
      )}
      {messages && (
        <ol className="mt-3 max-h-64 overflow-y-auto rounded-xl border border-gray-200 p-3 text-sm">
          {messages.length === 0 && <li>{t('community.review.sourceGone')}</li>}
          {messages.map((m) => (
            <li key={m.id} className="mb-1">
              <b>{t(`community.role.${m.role}`)}:</b> <span className="whitespace-pre-wrap">{m.text}</span>
            </li>
          ))}
        </ol>
      )}

      {!draft && (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {c.kind === 'new' && (
            <select
              aria-label={t('community.review.forum')}
              className={`${field} !w-auto max-w-[260px]`}
              value={c.forumNumber ?? ''}
              disabled={busy}
              onChange={(e) => saveForum(e.target.value ? Number(e.target.value) : null)}
            >
              <option value="">{t('community.review.chooseForum')}</option>
              {forums.map((f) => (
                <option key={f.number} value={f.number}>{f.title}</option>
              ))}
            </select>
          )}
          <button type="button" className={primary} disabled={busy || needsForum} onClick={publish}>
            {t(c.blockers.length ? 'community.review.publishAnyway' : 'community.review.publish')}
          </button>
          <button type="button" className={secondary} disabled={busy} onClick={() => setDraft({ title: c.title, question: c.question, answer: c.answer, description: c.description, forumNumber: c.forumNumber, tags: c.tags.join(', ') })}>
            {t('community.review.edit')}
          </button>
          <button type="button" className={secondary} disabled={busy} aria-expanded={merging} aria-controls={`${id}-merge`} onClick={() => setMerging(!merging)}>
            {t('community.review.merge')}
          </button>
          <button type="button" className={secondary} disabled={busy} aria-expanded={Boolean(messages)} onClick={showSource}>
            {t('community.review.source')}
          </button>
          <button type="button" className={`${secondary} text-red-600 dark:text-red-400`} disabled={busy} onClick={() => act(async () => { await communityApi.reject(appId, c._id); onDone(); })}>
            {t('community.review.reject')}
          </button>
        </div>
      )}
      {merging && !draft && (
        <label id={`${id}-merge`} className="mt-3 block text-sm">
          {t('community.review.mergeInto')}
          <select className={`${field} mt-1`} value="" disabled={busy} onChange={(e) => act(async () => { await communityApi.merge(appId, c._id, Number(e.target.value)); onDone(); })}>
            <option value="" />
            {topics.map((x) => (
              <option key={x.number} value={x.number}>{x.title}</option>
            ))}
          </select>
        </label>
      )}
    </li>
  );
}

export function ReviewQueue({ appId, reloadKey }: { appId: string; reloadKey: number }) {
  const { t } = useTranslation();
  const [items, setItems] = useState<CommunityCandidate[] | null>(null);
  const [forums, setForums] = useState<CommunityForum[]>([]);
  const [topics, setTopics] = useState<CommunityTopic[]>([]);

  const load = useCallback(async () => {
    try {
      const [q, f, tp] = await Promise.all([communityApi.candidates(appId), communityApi.forums(appId), communityApi.topics(appId)]);
      const parents = new Set(f.map((x) => x.parentNumber).filter(Boolean));
      setItems(q.items);
      setForums(f.filter((x) => !parents.has(x.number) || x.topics > 0));
      setTopics(tp);
    } catch (e) {
      toast.error(apiError(e).message);
      setItems([]);
    }
  }, [appId]);

  useEffect(() => {
    void load();
  }, [load, reloadKey]);

  if (!items) return <p className="text-sm text-gray-500">{t('community.loading')}</p>;
  if (!items.length) return <p className="rounded-xl bg-brand-150 p-4 text-sm">{t('community.review.empty')}</p>;
  return (
    <ul className="grid gap-4">
      {items.map((c) => (
        <CandidateCard key={c._id} appId={appId} candidate={c} forums={forums} topics={topics} onDone={load} />
      ))}
    </ul>
  );
}
