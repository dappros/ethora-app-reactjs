import { useEffect, useState } from 'react';
import { toast } from 'react-toastify';
import { Survey, SurveyResults, communityApi } from '../../communityApi';
import { useTranslation } from '../../i18n/useTranslation';
import { apiError } from '../../utils/apiError';
import { secondary } from './ReviewQueue';

function Bar({ label, count, share }: { label: string; count: number; share: string }) {
  return (
    <li>
      <div className="mb-1 flex justify-between gap-4 text-sm">
        <span className="min-w-0 break-words">{label}</span>
        <span className="shrink-0 tabular-nums"><b>{count}</b> <span className="text-gray-500">{share}%</span></span>
      </div>
      <div className="h-2.5 overflow-hidden rounded-full bg-gray-100" aria-hidden="true">
        <div className="h-full rounded-full bg-brand-500" style={{ width: `${share}%` }} />
      </div>
    </li>
  );
}

export function SurveyResultsView({ appId, survey, onBack }: { appId: string; survey: Survey; onBack: () => void }) {
  const { t, locale } = useTranslation();
  const [data, setData] = useState<SurveyResults | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    communityApi.surveyResults(appId, survey.number).then(setData).catch((e) => setError(apiError(e).message));
  }, [appId, survey.number]);

  const csv = async () => {
    try {
      const url = URL.createObjectURL(await communityApi.surveyCsv(appId, survey.number));
      const a = document.createElement('a');
      a.href = url;
      a.download = `survey-${survey.number}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      toast.error(apiError(e).message);
    }
  };

  const ratingLabel = (v: number) => (v === 1 ? `1 (${t('community.sv.rating.poor')})` : v === 5 ? `5 (${t('community.sv.rating.excellent')})` : String(v));

  return (
    <div className="grid max-w-[760px] gap-8" data-testid="survey-results">
      <div>
        <button type="button" className="mb-3 text-sm font-semibold text-brand-500 hover:underline" onClick={onBack}>{t('community.sv.back')}</button>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h2 className="min-w-0 text-xl font-semibold">{survey.title}</h2>
          {data && data.answers > 0 && !data.hidden && <button type="button" className={secondary} onClick={csv}>{t('community.ins.csv')}</button>}
        </div>
      </div>
      {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p>}
      {!data && !error && <p className="text-sm text-gray-500">{t('community.loading')}</p>}
      {data && (
        <>
          <div>
            <dl className="flex flex-wrap gap-x-10 gap-y-3">
              <div>
                <dt className="text-sm text-gray-500">{t('community.sv.res.answers')}</dt>
                <dd className="text-2xl font-semibold tabular-nums">{data.answers.toLocaleString(locale)}</dd>
              </div>
              {data.participation !== null && (
                <div>
                  <dt className="text-sm text-gray-500">{t('community.sv.res.participation')}</dt>
                  <dd className="text-2xl font-semibold tabular-nums">{data.participation.toLocaleString(locale)}%</dd>
                </div>
              )}
            </dl>
            <p className="mt-2 text-sm text-gray-500">{t('community.sv.res.basis').replace('{n}', data.members.toLocaleString(locale))}</p>
          </div>
          {data.hidden && <p className="rounded-xl bg-gray-100 px-4 py-3 text-sm">{t('community.sv.res.hidden')}</p>}
          {data.questions.map((q, i) => (
            <section key={q.id}>
              <h3 className="font-semibold">{i + 1}. {q.text}</h3>
              <p className="mb-3 text-sm text-gray-500">
                {[
                  t('community.sv.res.answered').replace('{n}', String(q.answered)),
                  q.average != null ? t('community.sv.res.average').replace('{n}', q.average.toLocaleString(locale)) : '',
                  q.kind === 'multiple' ? t('community.sv.res.several') : '',
                ].filter(Boolean).join(' · ')}
              </p>
              {q.options && <ul className="grid gap-3">{q.options.map((o) => <Bar key={o.id} label={o.text} count={o.count} share={String(o.share)} />)}</ul>}
              {q.values && <ul className="grid gap-3">{q.values.map((v) => <Bar key={v.value} label={ratingLabel(v.value)} count={v.count} share={String(v.share)} />)}</ul>}
              {q.texts && q.texts.length > 0 && (
                <ul className="max-h-[420px] divide-y divide-gray-100 overflow-y-auto rounded-xl border border-gray-200" tabIndex={0} aria-label={q.text}>
                  {q.texts.map((x, n) => (
                    <li key={n} className="px-4 py-3 text-sm">
                      <p className="whitespace-pre-line break-words">{x.text}</p>
                      {x.by && <p className="mt-1 text-gray-500">{x.by}</p>}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ))}
        </>
      )}
    </div>
  );
}
