// Community > Settings: "Put the community on your website", with snippets
// filled in for this App, and "Check my address".
import { useState } from 'react';
import { AddressCheck, apiOrigin, communityApi } from '../../communityApi';
import { useTranslation } from '../../i18n/useTranslation';
import { apiError } from '../../utils/apiError';
import { secondary } from './ReviewQueue';
import { siteSnippets } from './siteSnippets';

function Snippet({ label, code }: { label: string; code: string }) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };
  return (
    <div className="mt-3">
      <div className="mb-1 flex items-center justify-between gap-2">
        <span className="text-sm font-semibold">{label}</span>
        <button type="button" className="text-sm font-semibold text-brand-500 hover:underline" onClick={() => void copy()}>
          {copied ? t('community.guide.copied') : t('community.guide.copy')}
        </button>
      </div>
      <pre className="overflow-x-auto rounded-xl bg-gray-100 p-3 text-xs leading-relaxed text-gray-800">{code}</pre>
    </div>
  );
}

export function SiteGuide({ appId }: { appId: string }) {
  const { t } = useTranslation();
  const api = apiOrigin();
  const s = siteSnippets(appId, api);
  return (
    <details className="rounded-xl border border-gray-200 p-4" data-testid="community-site-guide">
      <summary className="cursor-pointer text-sm font-semibold">{t('community.guide.title')}</summary>
      <p className="mt-3 text-sm text-gray-600">{t('community.guide.intro')}</p>

      <h3 className="mt-5 text-sm font-semibold">{t('community.guide.sub.title')}</h3>
      <p className="mt-1 text-sm text-gray-600">{t('community.guide.sub.dns')}</p>
      <Snippet label={t('community.guide.dns')} code={s.dns} />
      <p className="mt-3 text-sm text-gray-600">{t('community.guide.sub.cloud')}</p>
      <p className="mt-1 text-sm text-gray-600">{t('community.guide.sub.self')}</p>
      <p className="mt-1 text-sm text-gray-600">{t('community.guide.sub.then').replace('{name}', 'community.example.com').replace('{url}', 'https://community.example.com')}</p>

      <h3 className="mt-6 text-sm font-semibold">{t('community.guide.path.title')}</h3>
      <p className="mt-1 text-sm text-gray-600">{t('community.guide.path.text')}</p>
      <Snippet label={t('community.guide.nginx')} code={s.nginx} />
      <Snippet label={t('community.guide.caddy')} code={s.caddy} />
      <Snippet label={t('community.guide.apache')} code={s.apache} />
      <Snippet label={t('community.guide.worker')} code={s.worker} />
      <p className="mt-3 text-sm text-gray-600">{t('community.guide.path.then').replace('{url}', 'https://example.com/community')}</p>

      <h3 className="mt-6 text-sm font-semibold">{t('community.guide.lessons')}</h3>
      <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-gray-600">
        <li>{t('community.guide.lesson.cache')}</li>
        <li>{t('community.guide.lesson.inject')}</li>
        <li>{t('community.guide.lesson.slash')}</li>
        <li>{t('community.guide.lesson.old')}</li>
      </ul>
    </details>
  );
}

const GOOD = new Set(['ok']);

export function AddressCheckButton({ appId }: { appId: string }) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<AddressCheck | null>(null);
  const [error, setError] = useState('');
  const check = async () => {
    setBusy(true);
    setError('');
    try {
      setResult(await communityApi.checkAddress(appId));
    } catch (e) {
      setResult(null);
      setError(apiError(e).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div data-testid="community-check-address">
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className={secondary} disabled={busy} onClick={() => void check()}>
          {busy ? t('community.check.running') : t('community.check.button')}
        </button>
        <span className="text-sm text-gray-600">{t('community.check.hint')}</span>
      </div>
      {error && <p className="mt-2 text-sm text-red-600" role="alert">{error}</p>}
      {result && (
        <div className="mt-3 rounded-xl border border-gray-200 p-3" aria-live="polite">
          <p className="text-sm text-gray-600">{t('community.check.at').replace('{address}', result.address)}</p>
          <ul className="mt-2 space-y-2">
            {result.findings.map((f, i) => (
              <li key={`${f.code}-${i}`} className="text-sm">
                <span className={GOOD.has(f.code) ? 'font-semibold text-green-700' : 'font-semibold text-amber-700'}>{t(`community.check.${f.code}`)}</span>
                {f.detail && <code className="mt-1 block break-all text-xs text-gray-500">{f.detail}</code>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
