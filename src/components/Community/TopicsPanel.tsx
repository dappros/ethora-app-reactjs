import { useCallback, useEffect, useState } from 'react';
import { toast } from 'react-toastify';
import { CommunityChoices, CommunityForum, CommunityTopic, communityApi } from '../../communityApi';
import { useTranslation } from '../../i18n/useTranslation';
import { apiError } from '../../utils/apiError';
import { field, labelClass, primary, secondary } from './ReviewQueue';

type ForumDraft = { number: number | null; title: string; description: string; parentNumber: number | null; pinnedRoom: string | null; teamOnly: boolean };

export function TopicsPanel({ appId, url }: { appId: string; url: string | null }) {
  const { t } = useTranslation();
  const [forums, setForums] = useState<CommunityForum[] | null>(null);
  const [topics, setTopics] = useState<CommunityTopic[]>([]);
  const [choices, setChoices] = useState<CommunityChoices | null>(null);
  const [draft, setDraft] = useState<ForumDraft | null>(null);

  const load = useCallback(async () => {
    try {
      const [f, tp, ch] = await Promise.all([communityApi.forums(appId), communityApi.topics(appId), communityApi.choices(appId)]);
      setForums(f);
      setTopics(tp);
      setChoices(ch);
    } catch (e) {
      toast.error(apiError(e).message);
    }
  }, [appId]);

  useEffect(() => {
    void load();
  }, [load]);

  const act = async (fn: () => Promise<unknown>) => {
    try {
      await fn();
      await load();
    } catch (e) {
      toast.error(apiError(e).message);
    }
  };
  const saveForum = () =>
    act(async () => {
      if (!draft) return;
      const body = { title: draft.title, description: draft.description, parentNumber: draft.parentNumber, pinnedRoom: draft.pinnedRoom, teamOnly: draft.teamOnly };
      if (draft.number === null) await communityApi.addForum(appId, { ...body, order: (forums?.length || 0) + 1 });
      else await communityApi.saveForum(appId, draft.number, body);
      setDraft(null);
    });

  if (!forums) return <p className="text-sm text-gray-500">{t('community.loading')}</p>;
  const top = forums.filter((f) => !f.parentNumber || !forums.some((p) => p.number === f.parentNumber));
  const ordered = top.flatMap((f) => [f, ...forums.filter((x) => x.parentNumber === f.number)]);

  return (
    <div className="grid gap-8">
      <section>
        <h2 className="mb-3 text-xl font-semibold">{t('community.forums.title')}</h2>
        <ul className="divide-y divide-gray-200">
          {ordered.map((f) => (
            <li key={f.number} className={`flex flex-wrap items-center gap-3 py-2 ${f.parentNumber ? 'pl-6' : ''}`}>
              <span className="min-w-0 flex-1">
                <span className="font-semibold">{f.title}</span> <span className="text-sm text-gray-500">{t('community.forums.topics').replace('{n}', String(f.topics))} · {t('community.forums.members').replace('{n}', String(f.members ?? 0))}</span>
              </span>
              <button type="button" className={secondary} onClick={() => setDraft({ number: f.number, title: f.title, description: f.description, parentNumber: f.parentNumber, pinnedRoom: f.pinnedRoom, teamOnly: Boolean(f.teamOnly) })}>{t('community.review.edit')}</button>
              {f.topics === 0 && !forums.some((x) => x.parentNumber === f.number) && (
                <button type="button" className={secondary} onClick={() => act(() => communityApi.deleteForum(appId, f.number))}>{t('community.forums.delete')}</button>
              )}
            </li>
          ))}
        </ul>
        {draft ? (
          <form className="mt-4 grid max-w-[640px] gap-3 rounded-2xl border border-gray-200 p-4" onSubmit={(e) => { e.preventDefault(); void saveForum(); }}>
            <label><span className={labelClass}>{t('community.forums.name')}</span><input className={field} required maxLength={120} value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} /></label>
            <label><span className={labelClass}>{t('community.forums.description')}</span><input className={field} maxLength={500} value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} /></label>
            <label>
              <span className={labelClass}>{t('community.forums.section')}</span>
              <select className={field} value={draft.parentNumber ?? ''} onChange={(e) => setDraft({ ...draft, parentNumber: e.target.value ? Number(e.target.value) : null })}>
                <option value="">{t('community.forums.noSection')}</option>
                {top.filter((f) => f.number !== draft.number).map((f) => <option key={f.number} value={f.number}>{f.title}</option>)}
              </select>
            </label>
            <label>
              <span className={labelClass}>{t('community.forums.pinned')}</span>
              <select className={field} value={draft.pinnedRoom || ''} onChange={(e) => setDraft({ ...draft, pinnedRoom: e.target.value || null })}>
                <option value="">{t('community.forums.noPinned')}</option>
                {choices?.rooms.map((r) => <option key={r.name} value={r.name}>{r.title}</option>)}
              </select>
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" className="h-4 w-4" checked={draft.teamOnly} onChange={(e) => setDraft({ ...draft, teamOnly: e.target.checked })} />
              {t('community.forums.teamOnly')}
            </label>
            <div className="flex gap-2">
              <button type="submit" className={primary}>{t('community.save')}</button>
              <button type="button" className={secondary} onClick={() => setDraft(null)}>{t('community.cancel')}</button>
            </div>
          </form>
        ) : (
          <button type="button" className={`${secondary} mt-3`} onClick={() => setDraft({ number: null, title: '', description: '', parentNumber: null, pinnedRoom: null, teamOnly: false })}>{t('community.forums.add')}</button>
        )}
      </section>

      <section>
        <h2 className="mb-3 text-xl font-semibold">{t('community.topics.title')}</h2>
        {!topics.length && <p className="text-sm text-gray-500">{t('community.topics.empty')}</p>}
        <ul className="divide-y divide-gray-200">
          {topics.map((x) => (
            <li key={x.number} className="flex flex-wrap items-center gap-3 py-2">
              <span className="min-w-0 flex-1">
                {url && x.status === 'published' ? (
                  <a className="font-semibold text-brand-500 hover:underline" href={`${url}topic/${x.number}-${x.slug}/`} target="_blank" rel="noreferrer">{x.title}</a>
                ) : (
                  <span className="font-semibold">{x.title}</span>
                )}
                <span className="block text-sm text-gray-500">
                  {[
                    t('community.topics.views').replace('{n}', String(x.views)),
                    t('community.topics.replies').replace('{n}', String(x.replies)),
                    x.askedCount > 1 ? t('community.review.asked').replace('{n}', String(x.askedCount)) : '',
                    x.unanswered ? t('community.topics.needsAnswer') : '',
                    x.status === 'hidden' ? t('community.topics.hidden') : '',
                  ].filter(Boolean).join(' · ')}
                </span>
              </span>
              <button type="button" className={secondary} onClick={() => act(() => communityApi.saveTopic(appId, x.number, { status: x.status === 'hidden' ? 'published' : 'hidden' }))}>
                {t(x.status === 'hidden' ? 'community.topics.show' : 'community.topics.hide')}
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
