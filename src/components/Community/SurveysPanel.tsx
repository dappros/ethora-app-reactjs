import { useCallback, useEffect, useState } from 'react';
import { toast } from 'react-toastify';
import { CommunityForum, Survey, SurveyBody, communityApi } from '../../communityApi';
import { useTranslation } from '../../i18n/useTranslation';
import { apiError } from '../../utils/apiError';
import { ConfirmModal } from '../modal/ConfirmModal';
import { primary, secondary } from './ReviewQueue';
import { SurveyForm } from './SurveyForm';
import { SurveyResultsView } from './SurveyResultsView';

const STATE: Record<Survey['state'], string> = {
  draft: 'bg-gray-100 text-gray-700',
  scheduled: 'bg-sky-100 text-sky-800 dark:bg-sky-900 dark:text-sky-100',
  open: 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-100',
  closed: 'bg-gray-100 text-gray-500',
};

type View = { name: 'list' } | { name: 'form' | 'results'; survey: Survey | null };
// What is asked before doing it. `body`: changes of the open form, saved first.
type Ask = { action: 'publish' | 'close' | 'delete'; survey: Survey | null; body?: SurveyBody };

export function SurveysPanel({ appId, url }: { appId: string; url: string | null }) {
  const { t, locale } = useTranslation();
  const [surveys, setSurveys] = useState<Survey[] | null>(null);
  const [forums, setForums] = useState<CommunityForum[]>([]);
  const [view, setView] = useState<View>({ name: 'list' });
  const [ask, setAsk] = useState<Ask | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [s, f] = await Promise.all([communityApi.surveys(appId), communityApi.forums(appId)]);
      setSurveys(s);
      setForums(f);
    } catch (e) {
      toast.error(apiError(e).message);
    }
  }, [appId]);

  useEffect(() => {
    void load();
  }, [load]);

  const act = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
      setView({ name: 'list' });
    } catch (e) {
      toast.error(apiError(e).message);
    } finally {
      setAsk(null);
      setBusy(false);
      await load();
    }
  };
  const save = (survey: Survey | null, body: SurveyBody) => (survey ? communityApi.saveSurvey(appId, survey.number, body) : communityApi.addSurvey(appId, body));
  const confirm = () =>
    act(async () => {
      if (!ask) return;
      let { survey } = ask;
      if (ask.body) {
        survey = await save(survey, ask.body);
        // Should publishing be refused, the form goes on with what was saved.
        setView({ name: 'form', survey });
      }
      if (!survey) return;
      if (ask.action === 'publish') await communityApi.publishSurvey(appId, survey.number);
      else if (ask.action === 'close') await communityApi.closeSurvey(appId, survey.number);
      else await communityApi.deleteSurvey(appId, survey.number);
    });

  const modal = ask && (
    <ConfirmModal
      title={t(`community.sv.ask.${ask.action}`)}
      message={t(`community.sv.ask.${ask.action}.text`)}
      confirmLabel={t(`community.sv.${ask.action}`)}
      danger={ask.action === 'delete'}
      busy={busy}
      onConfirm={confirm}
      onCancel={() => setAsk(null)}
    />
  );

  if (!surveys) return <p className="text-sm text-gray-500">{t('community.loading')}</p>;
  if (view.name === 'results' && view.survey) return <SurveyResultsView appId={appId} survey={view.survey} onBack={() => setView({ name: 'list' })} />;
  if (view.name === 'form') {
    const { survey } = view;
    return (
      <>
        <h2 className="mb-4 text-xl font-semibold">{t(survey ? 'community.sv.edit' : 'community.sv.new')}</h2>
        <SurveyForm
          survey={survey}
          forums={forums}
          busy={busy}
          onSave={(body, publish) => (publish ? setAsk({ action: 'publish', survey, body }) : void act(() => save(survey, body)))}
          onCancel={() => setView({ name: 'list' })}
        />
        {modal}
      </>
    );
  }

  const date = (iso: string) => new Date(iso).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' });
  const facts = (s: Survey) =>
    [
      t('community.sv.n.questions').replace('{n}', String(s.questions.length)),
      s.status !== 'draft' ? t('community.sv.n.answers').replace('{n}', String(s.answers)) : '',
      s.anonymous ? t('community.sv.anonymous') : '',
      forums.find((f) => f.number === s.forumNumber)?.title || t('community.sv.target.all'),
      s.opensAt && (s.state === 'draft' || s.state === 'scheduled') ? t('community.sv.opens').replace('{date}', date(s.opensAt)) : '',
      s.closesAt && s.state !== 'closed' ? t('community.sv.closes').replace('{date}', date(s.closesAt)) : '',
    ].filter(Boolean).join(' · ');

  return (
    <section data-testid="community-surveys">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-gray-600">{t('community.sv.hint')}</p>
        <button type="button" className={primary} onClick={() => setView({ name: 'form', survey: null })}>{t('community.sv.new')}</button>
      </div>
      {!surveys.length && <p className="text-sm text-gray-500">{t('community.sv.empty')}</p>}
      <ul className="divide-y divide-gray-200">
        {surveys.map((s) => (
          <li key={s.number} className="flex flex-wrap items-center gap-3 py-3">
            <span className="min-w-0 flex-1 basis-[260px]">
              {url && s.status !== 'draft' ? (
                <a className="font-semibold text-brand-500 hover:underline" href={`${url}${s.path.replace(/^\//, '')}`} target="_blank" rel="noreferrer">{s.title}</a>
              ) : (
                <span className="font-semibold">{s.title}</span>
              )}
              <span className={`ml-2 inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATE[s.state]}`}>{t(`community.sv.state.${s.state}`)}</span>
              <span className="block text-sm text-gray-500">{facts(s)}</span>
            </span>
            <span className="flex flex-wrap gap-2">
              {s.status !== 'draft' && <button type="button" className={secondary} onClick={() => setView({ name: 'results', survey: s })}>{t('community.sv.results')}</button>}
              <button type="button" className={secondary} onClick={() => setView({ name: 'form', survey: s })}>{t('community.review.edit')}</button>
              {s.status === 'draft' && <button type="button" className={secondary} onClick={() => setAsk({ action: 'publish', survey: s })}>{t('community.sv.publish')}</button>}
              {(s.state === 'open' || s.state === 'scheduled') && <button type="button" className={secondary} onClick={() => setAsk({ action: 'close', survey: s })}>{t('community.sv.close')}</button>}
              {s.status === 'draft' && <button type="button" className={secondary} onClick={() => setAsk({ action: 'delete', survey: s })}>{t('community.sv.delete')}</button>}
            </span>
          </li>
        ))}
      </ul>
      {modal}
    </section>
  );
}
