// App > Community: public topics made from the App's chats (backend
// modules/community). Review queue, topics and forums, settings.
import { useCallback, useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { toast } from 'react-toastify';
import { CommunityRun, CommunitySettings, communityApi } from '../communityApi';
import { CommunitySettingsForm } from '../components/Community/CommunitySettingsForm';
import { InsightsPanel } from '../components/Community/InsightsPanel';
import { ReviewQueue, primary, secondary } from '../components/Community/ReviewQueue';
import { StaffPanel } from '../components/Community/StaffPanel';
import { SurveysPanel } from '../components/Community/SurveysPanel';
import { TopicsPanel } from '../components/Community/TopicsPanel';
import { useTranslation } from '../i18n/useTranslation';
import { apiError } from '../utils/apiError';

const TABS = ['review', 'topics', 'surveys', 'insights', 'settings'] as const;
const POLL_MS = 3000;

export default function AppCommunity() {
  const { t, locale } = useTranslation();
  const { appId = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const [settings, setSettings] = useState<CommunitySettings | null>(null);
  const [error, setError] = useState('');
  const [run, setRun] = useState<CommunityRun | null>(null);
  // Runs before this one were there when "Read the chats now" was pressed.
  const [waitingSince, setWaitingSince] = useState<number | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const tab = TABS.find((x) => x === params.get('view')) || 'review';

  const loadRuns = useCallback(async () => {
    const [latest] = await communityApi.runs(appId);
    setRun(latest || null);
    return latest;
  }, [appId]);

  useEffect(() => {
    setSettings(null);
    setError('');
    communityApi.settings(appId).then(setSettings).catch((e) => setError(apiError(e).message));
    loadRuns().catch(() => {});
  }, [appId, loadRuns]);

  useEffect(() => {
    if (waitingSince === null) return;
    const timer = setInterval(async () => {
      try {
        const latest = await loadRuns();
        const finished = latest && latest.status !== 'running' && new Date(latest.startedAt).getTime() >= waitingSince - 5000;
        if (finished || Date.now() - waitingSince > 5 * 60_000) {
          setWaitingSince(null);
          setReloadKey((n) => n + 1);
        }
      } catch {
        // The next tick asks again.
      }
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [waitingSince, loadRuns]);

  const start = async () => {
    try {
      await communityApi.run(appId);
      setWaitingSince(Date.now());
    } catch (e) {
      toast.error(apiError(e).message);
    }
  };
  const turnOn = async () => {
    try {
      setSettings(await communityApi.saveSettings(appId, { enabled: true }));
    } catch (e) {
      toast.error(apiError(e).message);
    }
  };

  if (error) return <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p>;
  if (!settings) return <p className="text-sm text-gray-500">{t('community.loading')}</p>;

  const status =
    waitingSince !== null || run?.status === 'running'
      ? t('community.run.running')
      : !run
        ? t('community.run.never')
        : run.status === 'paused'
          ? t('community.run.paused')
          : run.status === 'failed'
            ? t('community.run.failed').replace('{error}', run.error)
            : t('community.run.last')
                .replace('{time}', new Date(run.startedAt).toLocaleString(locale))
                .replace('{conversations}', String(run.conversations))
                .replace('{kept}', String(run.kept))
                .replace('{duplicates}', String(run.duplicates))
                .replace('{dropped}', String(run.dropped));

  return (
    <div data-testid="app-community">
      <div className="mb-4 flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
        <div className="min-w-0">
          <h2 className="font-varela text-[24px]">{t('community.title')}</h2>
          <p className="max-w-[720px] text-sm text-gray-500">{t('community.intro')}</p>
        </div>
        {settings.enabled && settings.url && (
          <a className={`${secondary} shrink-0 self-start`} href={settings.url} target="_blank" rel="noreferrer">{t('community.open')}</a>
        )}
      </div>

      {!settings.enabled && tab !== 'settings' ? (
        <div className="rounded-2xl border border-gray-200 p-6 text-center">
          <p className="mb-3 font-semibold">{t('community.offTitle')}</p>
          <button type="button" className={primary} onClick={turnOn}>{t('community.turnOn')}</button>
        </div>
      ) : (
        <>
          <nav aria-label={t('community.title')} className="mb-4 flex flex-wrap gap-2">
            {TABS.map((x) => (
              <button
                key={x}
                type="button"
                aria-current={tab === x ? 'page' : undefined}
                className={`rounded-full px-4 py-1.5 text-sm font-semibold ${tab === x ? 'bg-brand-500 text-white' : 'bg-gray-100 text-gray-700'}`}
                onClick={() => setParams(x === 'review' ? {} : { view: x }, { replace: true })}
              >
                {t(`community.tab.${x}`)}
              </button>
            ))}
          </nav>
          {tab === 'review' && (
            <>
              <div className="mb-4 flex flex-wrap items-center gap-3">
                <button type="button" className={secondary} disabled={waitingSince !== null} onClick={start}>{t('community.run.now')}</button>
                <p className="text-sm text-gray-600" aria-live="polite">{status}</p>
              </div>
              <ReviewQueue appId={appId} reloadKey={reloadKey} />
            </>
          )}
          {tab === 'topics' && <TopicsPanel appId={appId} url={settings.url} />}
          {tab === 'surveys' && <SurveysPanel appId={appId} url={settings.url} />}
          {tab === 'insights' && <InsightsPanel appId={appId} url={settings.url} />}
          {tab === 'settings' && (
            <div className="grid gap-8">
              <CommunitySettingsForm key={appId} appId={appId} settings={settings} onSaved={setSettings} />
              <StaffPanel appId={appId} />
            </div>
          )}
        </>
      )}
    </div>
  );
}
