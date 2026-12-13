// Ethora.com platform, copyright: Dappros Ltd (c) 2026, all rights reserved
//
// App Settings > AI models: the default chat model of the App's agents and,
// under Advanced, the App's own OpenAI-compatible endpoint (backend
// modules/aiModels, GET/PUT /v2/apps/:appId/ai-settings).
//
// The model list comes from the server: the providers its operator set up,
// with tier and price. Premium models (and the own endpoint) show disabled on
// an App without a paid plan where the server enforces plans. On the hosted
// multi-tenant service a warning sits next to the own endpoint: its key is
// stored on a server shared with other tenants.
//
// An agent's own model (Agent settings) wins over the App default.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'react-toastify';
import { AppAiSettings, httpGetAppAiSettings, httpSetAppAiSettings } from '../../http';
import { ModelOptions } from '../../components/AiModelOptions';
import { useTranslation } from '../../i18n/useTranslation';
import { useAppStore } from '../../store/useAppStore';
import { apiError } from '../../utils/apiError';

export function AiModels({ appId }: { appId: string }) {
  const { t } = useTranslation();
  const billingEnabled = useAppStore((s) => s.billingEnabled);
  const [settings, setSettings] = useState<AppAiSettings | null>(null);
  const [loadError, setLoadError] = useState('');
  const [chatModel, setChatModel] = useState('');
  const [enabled, setEnabled] = useState(false);
  const [baseUrl, setBaseUrl] = useState('');
  const [model, setModel] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [trEnabled, setTrEnabled] = useState(true);
  const [trModel, setTrModel] = useState('');
  const [saving, setSaving] = useState(false);

  const apply = useCallback((s: AppAiSettings) => {
    setSettings(s);
    setChatModel(s.chatModel || '');
    setEnabled(s.custom.enabled);
    setBaseUrl(s.custom.baseUrl);
    setModel(s.custom.model);
    setApiKey('');
    setTrEnabled(s.translation?.enabled !== false);
    setTrModel(s.translation?.model || '');
  }, []);

  useEffect(() => {
    let alive = true;
    httpGetAppAiSettings(appId)
      .then((r) => alive && apply(r.data.result))
      .catch((e) => alive && setLoadError(apiError(e).message));
    return () => {
      alive = false;
    };
  }, [appId, apply]);

  const serverDefaultLabel = useMemo(() => {
    const d = settings?.models.find((m) => m.ref === settings.serverDefault);
    return d ? d.label : settings?.serverDefault || '';
  }, [settings]);

  if (loadError) return <p className="p-4 text-sm text-red-600">{loadError}</p>;
  if (!settings) return <p className="p-4 text-sm text-gray-500">{t('aiModels.loading')}</p>;

  const access = settings.access;
  const customLocked = !access.customAllowed;
  const modelDirty = chatModel !== (settings.chatModel || '');
  const customDirty =
    enabled !== settings.custom.enabled || baseUrl !== settings.custom.baseUrl || model !== settings.custom.model || apiKey !== '';

  const save = async (body: Parameters<typeof httpSetAppAiSettings>[1]) => {
    setSaving(true);
    try {
      const r = await httpSetAppAiSettings(appId, body);
      apply(r.data.result);
      toast.success(t('aiModels.saved'));
    } catch (e) {
      toast.error(`${t('aiModels.saveFailed')} ${apiError(e).message}`);
    } finally {
      setSaving(false);
    }
  };

  const premiumLocked = settings.models.some((m) => !m.available && m.unavailableReason === 'paid_plan');
  const trDirty = trEnabled !== (settings.translation?.enabled !== false) || trModel !== (settings.translation?.model || '');

  return (
    <section className="max-w-2xl p-1 md:p-4 space-y-6" data-testid="app-ai-models">
      <div>
        <h2 className="text-lg font-semibold">{t('aiModels.title')}</h2>
        <p className="mt-1 text-sm text-gray-600">{t('aiModels.intro')}</p>
      </div>

      <div className="space-y-2">
        <label htmlFor="ai-default-model" className="block text-sm font-semibold text-gray-700">
          {t('aiModels.defaultModel')}
        </label>
        <select
          id="ai-default-model"
          className="w-full rounded-lg border px-3 py-2 text-sm"
          value={chatModel}
          onChange={(e) => setChatModel(e.target.value)}
          disabled={saving}
          data-testid="app-ai-default-model"
        >
          <option value="">{t('aiModels.serverDefault').replace('{model}', serverDefaultLabel)}</option>
          <ModelOptions models={settings.models} />
        </select>
        <p className="text-xs text-gray-500">{t('aiModels.priceNote')}</p>
        {!settings.providersReachable && <p className="text-xs text-amber-700">{t('aiModels.providersUnreachable')}</p>}
        {premiumLocked && (
          <p className="text-xs text-gray-600">
            {t('aiModels.premiumNote')}{' '}
            {billingEnabled && (
              <Link to="/app/admin/billing" className="text-brand-500 underline">
                {t('aiModels.seePlans')}
              </Link>
            )}
          </p>
        )}
        <button
          type="button"
          className="h-9 rounded-lg bg-brand-500 px-4 text-sm font-semibold text-white disabled:opacity-50"
          disabled={saving || !modelDirty}
          onClick={() => save({ chatModel })}
          data-testid="app-ai-default-model-save"
        >
          {t('aiModels.save')}
        </button>
      </div>

      <div className="space-y-2" data-testid="app-ai-translation">
        <h3 className="text-sm font-semibold text-gray-700">{t('aiModels.translationTitle')}</h3>
        <p className="text-xs text-gray-500">{t('aiModels.translationIntro')}</p>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={trEnabled} disabled={saving} onChange={(e) => setTrEnabled(e.target.checked)} data-testid="app-ai-translation-enabled" />
          {t('aiModels.translationEnabled')}
        </label>
        <select
          className="w-full rounded-lg border px-3 py-2 text-sm"
          value={trModel}
          disabled={saving || !trEnabled}
          onChange={(e) => setTrModel(e.target.value)}
          aria-label={t('aiModels.translationModel')}
          data-testid="app-ai-translation-model"
        >
          <option value="">{t('aiModels.translationServerDefault')}</option>
          <ModelOptions models={settings.models.filter((m) => m.provider !== 'custom')} />
        </select>
        <button
          type="button"
          className="h-9 rounded-lg bg-brand-500 px-4 text-sm font-semibold text-white disabled:opacity-50"
          disabled={saving || !trDirty}
          onClick={() => save({ translation: { enabled: trEnabled, model: trModel } })}
          data-testid="app-ai-translation-save"
        >
          {t('aiModels.save')}
        </button>
      </div>

      <details className="rounded-lg border p-3" open={settings.custom.enabled}>
        <summary className="cursor-pointer text-sm font-semibold text-gray-700">{t('aiModels.customTitle')}</summary>
        <div className={`mt-3 space-y-3 ${customLocked ? 'opacity-60' : ''}`} data-testid="app-ai-custom">
          <p className="text-sm text-gray-600">{t('aiModels.customIntro')}</p>
          {customLocked && (
            <p className="text-sm font-medium text-gray-700" data-testid="app-ai-custom-locked">
              {t('aiModels.customPaidOnly')}{' '}
              {billingEnabled && (
                <Link to="/app/admin/billing" className="text-brand-500 underline">
                  {t('aiModels.seePlans')}
                </Link>
              )}
            </p>
          )}
          {access.multiTenantWarning && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900" role="alert" data-testid="app-ai-custom-warning">
              <p className="font-semibold">{t('aiModels.warningTitle')}</p>
              <p className="mt-1">{t('aiModels.warningText')}</p>
            </div>
          )}
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={enabled} disabled={customLocked || saving} onChange={(e) => setEnabled(e.target.checked)} />
            {t('aiModels.customEnabled')}
          </label>
          <div>
            <label htmlFor="ai-custom-url" className="block text-xs font-semibold text-gray-600">{t('aiModels.customUrl')}</label>
            <input
              id="ai-custom-url"
              className="w-full rounded-lg border px-3 py-2 font-mono text-sm"
              placeholder="https://llm.example.com/v1"
              value={baseUrl}
              disabled={customLocked || saving}
              onChange={(e) => setBaseUrl(e.target.value)}
            />
          </div>
          <div>
            <label htmlFor="ai-custom-model" className="block text-xs font-semibold text-gray-600">{t('aiModels.customModel')}</label>
            <input
              id="ai-custom-model"
              className="w-full rounded-lg border px-3 py-2 font-mono text-sm"
              placeholder="llama-4-scout"
              value={model}
              disabled={customLocked || saving}
              onChange={(e) => setModel(e.target.value)}
            />
          </div>
          <div>
            <label htmlFor="ai-custom-key" className="block text-xs font-semibold text-gray-600">{t('aiModels.customKey')}</label>
            <input
              id="ai-custom-key"
              type="password"
              autoComplete="off"
              className="w-full rounded-lg border px-3 py-2 font-mono text-sm"
              placeholder={settings.custom.hasKey ? t('aiModels.keySaved') : t('aiModels.keyNone')}
              value={apiKey}
              disabled={customLocked || saving}
              onChange={(e) => setApiKey(e.target.value)}
            />
            <p className="mt-1 text-xs text-gray-500">{t('aiModels.keyHint')}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="h-9 rounded-lg bg-brand-500 px-4 text-sm font-semibold text-white disabled:opacity-50"
              disabled={customLocked || saving || !customDirty}
              onClick={() => save({ custom: { enabled, baseUrl, model, ...(apiKey ? { apiKey } : {}) } })}
              data-testid="app-ai-custom-save"
            >
              {t('aiModels.save')}
            </button>
            {settings.custom.hasKey && (
              <button
                type="button"
                className="h-9 rounded-lg border px-4 text-sm disabled:opacity-50"
                disabled={saving}
                onClick={() => save({ custom: { enabled: false, apiKey: '' } })}
              >
                {t('aiModels.removeKey')}
              </button>
            )}
          </div>
          <p className="text-xs text-gray-500">{t('aiModels.customUse')}</p>
        </div>
      </details>
    </section>
  );
}
