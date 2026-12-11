// /app/community: the topics of the App's community, ordered for the member
// who is signed in (backend modules/community/feed.js). Each says why it is
// there; one switch turns the personal ordering off.
import { useCallback, useEffect, useState } from 'react';
import { NavLink } from 'react-router-dom';
import { CommunityFeedResult, FeedItem, communityApi } from '../../communityApi';
import { primary, secondary } from '../../components/Community/ReviewQueue';
import { useTranslation } from '../../i18n/useTranslation';
import { apiError } from '../../utils/apiError';
import { clearReturnPath } from '../../utils/returnPath';

// The ordering is worked out in the background after a change; look again.
const RECHECK_MS = 4000;

function Item({ item }: { item: FeedItem }) {
  const { t, locale } = useTranslation();
  const why = t(`community.why.${item.reason.kind}`)
    .replace('{text}', item.reason.text || '')
    .replace('{n}', String(item.reason.count || ''));
  const facts = [
    item.forum,
    item.replies ? t('community.topics.replies').replace('{n}', String(item.replies)) : '',
    item.views ? t('community.topics.views').replace('{n}', String(item.views)) : '',
    new Date(item.lastActivityAt).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' }),
  ].filter(Boolean);
  return (
    <li className="rounded-2xl border border-gray-200 p-4" data-testid="community-feed-item">
      <p className="mb-1 text-xs font-semibold text-brand-600">{why}</p>
      <h2 className="text-lg font-semibold">
        <a className="hover:underline" href={item.path}>{item.title}</a>
      </h2>
      {item.text && (
        <p className="mt-1 text-sm text-gray-700">
          {item.answered && <b>{t('community.feed.answered')} </b>}
          {item.text}
        </p>
      )}
      <p className="mt-2 text-xs text-gray-500">{facts.join(' · ')}</p>
    </li>
  );
}

export default function CommunityFeed() {
  const { t } = useTranslation();
  const [feed, setFeed] = useState<CommunityFeedResult | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setFeed(await communityApi.feed());
      setError('');
    } catch (e) {
      const { code, message } = apiError(e);
      setError(code === 'COMMUNITY_OFF' ? t('community.none') : message);
    }
  }, [t]);

  useEffect(() => {
    clearReturnPath();
    void load();
  }, [load]);

  // Nothing to order by yet: it may just not be worked out yet.
  const waiting = Boolean(feed?.personal && !feed.hasHistory);
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => void load(), RECHECK_MS);
    return () => clearTimeout(timer);
  }, [waiting, load]);

  const setPersonal = async (personal: boolean) => {
    setBusy(true);
    try {
      await communityApi.setPersonalFeed(personal);
      await load();
    } catch (e) {
      setError(apiError(e).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="h-full overflow-y-auto bg-white p-4 md:rounded-2xl md:p-8" data-testid="community-feed">
      <div className="mx-auto max-w-[760px]">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h1 className="font-varela text-[28px]">{t(feed && (!feed.personal || !feed.hasHistory) ? 'community.feed.titleAll' : 'community.feed.title')}</h1>
          <div className="flex gap-2">
            <a className={secondary} href="/community/">{t('community.feed.all')}</a>
            <NavLink className={primary} to="/app/community/new">{t('community.new.title')}</NavLink>
          </div>
        </div>
        {feed && (
          <div className="mb-5">
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" className="h-4 w-4" checked={feed.personal} disabled={busy} onChange={(e) => void setPersonal(e.target.checked)} />
              {t('community.feed.personal')}
            </label>
            <p className="mt-1 text-sm text-gray-600">{t(waiting ? 'community.feed.noHistory' : 'community.feed.personalHint')}</p>
          </div>
        )}
        {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p>}
        {!feed && !error && <p className="text-sm text-gray-500">{t('community.loading')}</p>}
        {feed && !feed.items.length && <p className="text-sm text-gray-600">{t('community.feed.empty')}</p>}
        {feed && (
          <ul className="grid gap-3">
            {feed.items.map((item) => (
              <Item key={item.number} item={item} />
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
