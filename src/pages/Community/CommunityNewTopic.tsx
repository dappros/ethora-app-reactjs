// /app/community/new: a member starts a topic. The public pages link here,
// so signing in (AppLayout) comes first and returns to it.
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { communityApi } from '../../communityApi';
import { field, labelClass, primary } from '../../components/Community/ReviewQueue';
import { useTranslation } from '../../i18n/useTranslation';
import { apiError } from '../../utils/apiError';
import { clearReturnPath } from '../../utils/returnPath';

type Forum = { number: number; title: string; parentNumber: number | null };

export default function CommunityNewTopic() {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const [forums, setForums] = useState<Forum[] | null>(null);
  const [forum, setForum] = useState(params.get('forum') || '');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    clearReturnPath();
    communityApi
      .memberForums()
      .then((r) => setForums(r.forums))
      .catch((e) => setError(apiError(e).code === 'COMMUNITY_OFF' ? t('community.none') : apiError(e).message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const send = async () => {
    setBusy(true);
    setError('');
    try {
      const r = await communityApi.createTopic({ title, body, forumNumber: Number(forum) });
      window.location.assign(`${r.path}#chat`);
    } catch (e) {
      setError(apiError(e).message);
      setBusy(false);
    }
  };

  const known = forums?.some((f) => String(f.number) === forum);

  return (
    <div className="h-full overflow-y-auto bg-white p-4 md:rounded-2xl md:p-8">
      <form className="mx-auto grid max-w-[720px] gap-5" onSubmit={(e) => { e.preventDefault(); void send(); }}>
        <h1 className="font-varela text-[28px]">{t('community.new.title')}</h1>
        <label>
          <span className={labelClass}>{t('community.new.forum')}</span>
          <select className={field} required value={known ? forum : ''} onChange={(e) => setForum(e.target.value)}>
            <option value="">{t('community.review.chooseForum')}</option>
            {forums?.map((f) => <option key={f.number} value={f.number}>{f.title}</option>)}
          </select>
        </label>
        <label>
          <span className={labelClass}>{t('community.new.subject')}</span>
          <input className={field} required minLength={5} maxLength={150} placeholder={t('community.new.subjectHint')} value={title} onChange={(e) => setTitle(e.target.value)} />
        </label>
        <label>
          <span className={labelClass}>{t('community.new.message')}</span>
          <textarea className={field} required minLength={10} maxLength={10000} rows={8} value={body} onChange={(e) => setBody(e.target.value)} />
        </label>
        <p className="text-sm text-gray-600">{t('community.new.public')}</p>
        {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p>}
        <div>
          <button type="submit" className={primary} disabled={busy || !forums}>{t(busy ? 'community.new.sending' : 'community.new.send')}</button>
        </div>
      </form>
    </div>
  );
}
