// Ethora.com platform, copyright: Dappros Ltd (c) 2026, all rights reserved
//
// Agent Settings > Knowledge > Products: the agent's product catalogue.
//
// The agent answers questions about products, prices, stock and links from
// these records (its search_products tool), not from crawled pages. They come
// from a connected store (WooCommerce or a Google Merchant feed, refreshed on
// a schedule by the server) or from imports through the API. This panel connects and manages
// stores, shows what each import did, and lists the products.
import classNames from 'classnames';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'react-toastify';
import {
  AgentProduct,
  ProductCatalogSource,
  ProductFeed,
  ProductFeedKind,
  httpCreateProductFeed,
  httpDeleteAgentProducts,
  httpDeleteProductFeed,
  httpGetAgentProductsStatus,
  httpListAgentProducts,
  httpListProductFeeds,
  httpRunProductFeed,
  httpUpdateProductFeed,
} from '../../../http';
import { useTranslation } from '../../../i18n/useTranslation';
import { ModelAgent } from '../../../models';

const PAGE_SIZE = 50;
const MAX_FEEDS = 5;
const REFRESH_CHOICES = [6, 12, 24, 48, 168];
// Minutes between the changes checks between refreshes; 0 = off.
const CHANGES_CHOICES = [0, 5, 15, 30, 60];

type ApiError = { response?: { data?: { error?: string; code?: string } }; message?: string };

const errorCode = (e: unknown) => (e as ApiError)?.response?.data?.code || '';
const errorText = (e: unknown) => (e as ApiError)?.response?.data?.error || (e as ApiError)?.message || '';

// The store check errors the API returns (STORE_*), in plain words.
const STORE_ERROR_KEYS: Record<string, string> = {
  STORE_AUTH: 'agentProducts.errorAuth',
  STORE_NOT_WOOCOMMERCE: 'agentProducts.errorNotWoo',
  STORE_NOT_JSON: 'agentProducts.errorNotJson',
  STORE_URL_PROTOCOL_NOT_ALLOWED: 'agentProducts.errorHttps',
  STORE_SSRF_BLOCKED: 'agentProducts.errorPrivate',
  STORE_INVALID_URL: 'agentProducts.errorUrl',
  STORE_NETWORK: 'agentProducts.errorNetwork',
  STORE_TIMEOUT: 'agentProducts.errorNetwork',
  STORE_ERROR: 'agentProducts.errorStore',
  STORE_NOT_FEED: 'agentProducts.errorNotFeed',
  STORE_EMPTY_FEED: 'agentProducts.errorEmptyFeed',
  STORE_INCOMPLETE_FEED: 'agentProducts.errorIncompleteFeed',
  STORE_TOO_LARGE: 'agentProducts.errorTooLarge',
  NOT_FEED: 'agentProducts.errorNotFeed',
  EMPTY_FEED: 'agentProducts.errorEmptyFeed',
  INCOMPLETE_FEED: 'agentProducts.errorIncompleteFeed',
  TOO_LARGE: 'agentProducts.errorTooLarge',
  AUTH: 'agentProducts.errorAuth',
  NOT_WOOCOMMERCE: 'agentProducts.errorNotWoo',
  NOT_JSON: 'agentProducts.errorNotJson',
  URL_PROTOCOL_NOT_ALLOWED: 'agentProducts.errorHttps',
  SSRF_BLOCKED: 'agentProducts.errorPrivate',
  NETWORK: 'agentProducts.errorNetwork',
  TIMEOUT: 'agentProducts.errorNetwork',
};

function useStoreError() {
  const { t } = useTranslation();
  return useCallback(
    (code: string, fallback: string) => (STORE_ERROR_KEYS[code] ? t(STORE_ERROR_KEYS[code]) : fallback),
    [t],
  );
}

function hostOf(url: string) {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

function formatPrice(value: number | null, currency: string | undefined, locale: string) {
  if (value === null || value === undefined) return '';
  if (currency && /^[A-Z]{3}$/.test(currency)) {
    try {
      return new Intl.NumberFormat(locale, { style: 'currency', currency, maximumFractionDigits: 2 }).format(value);
    } catch {
      // an unknown code: fall through
    }
  }
  return `${value.toLocaleString(locale)}${currency ? ` ${currency}` : ''}`;
}

const formatDate = (iso: string | null | undefined, locale: string) => (iso ? new Date(iso).toLocaleString(locale) : '');

export const ProductsPanel: React.FC<{ agent: ModelAgent; isDisabled?: boolean }> = ({ agent, isDisabled }) => {
  const { t, locale } = useTranslation();
  const [feeds, setFeeds] = useState<ProductFeed[] | null>(null);
  const [sources, setSources] = useState<ProductCatalogSource[]>([]);
  const [total, setTotal] = useState(0);
  const [showConnect, setShowConnect] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  const load = useCallback(async () => {
    try {
      const [f, s] = await Promise.all([httpListProductFeeds(agent.id), httpGetAgentProductsStatus(agent.id)]);
      setFeeds(Array.isArray(f.data?.feeds) ? f.data.feeds : []);
      setSources(Array.isArray(s.data?.sources) ? s.data.sources : []);
      setTotal(typeof s.data?.total === 'number' ? s.data.total : 0);
    } catch (e) {
      setFeeds([]);
      toast.error(`${t('agentProducts.loadFailed')} ${errorText(e)}`);
    }
  }, [agent.id, t]);

  useEffect(() => {
    load();
  }, [load]);

  // While a store is being read, look again every few seconds; when it
  // settles, the product list reloads too.
  const busyFeeds = (feeds || []).some((f) => f.running || f.status === 'running' || f.status === 'pending');
  useEffect(() => {
    if (!busyFeeds) return;
    const timer = window.setInterval(load, 3000);
    return () => window.clearInterval(timer);
  }, [busyFeeds, load]);
  useEffect(() => {
    if (!busyFeeds) setRefreshKey((k) => k + 1);
  }, [busyFeeds]);

  const feedBySource = useMemo(() => new Map((feeds || []).map((f) => [f.source, f])), [feeds]);
  const sourceLabel = useCallback(
    (source: string) => {
      const feed = feedBySource.get(source);
      if (feed) return hostOf(feed.url);
      if (source.startsWith('feed-')) return t('agentProducts.sourceDisconnected');
      return t('agentProducts.sourceApi').replace('{source}', source);
    },
    [feedBySource, t],
  );

  if (feeds === null) return <div className="text-sm text-gray-500">{t('agentProducts.loading')}</div>;

  const canAddFeed = !isDisabled && feeds.length < MAX_FEEDS;
  const otherSources = sources.filter((s) => !feedBySource.has(s.source));
  // Every source the product list can be narrowed to: connected stores first.
  const listSources = Array.from(new Set([...feeds.map((f) => f.source), ...sources.map((s) => s.source)]));

  return (
    <div className="space-y-5 max-w-4xl" data-testid="agent-products">
      <p className="text-sm text-gray-600">{t('agentProducts.description')}</p>

      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-base font-semibold">{t('agentProducts.storesHeading')}</h3>
          {canAddFeed && feeds.length > 0 && !showConnect && (
            <button onClick={() => setShowConnect(true)} className="text-sm text-brand-500 hover:underline">
              {t('agentProducts.addStore')}
            </button>
          )}
        </div>
        {feeds.map((feed) => (
          <FeedCard
            key={feed.id}
            agentId={agent.id}
            feed={feed}
            isDisabled={isDisabled}
            onChanged={load}
            onStarted={(started) => setFeeds((list) => (list || []).map((f) => (f.id === started.id ? { ...f, ...started, running: true, status: 'running' } : f)))}
          />
        ))}
        {(feeds.length === 0 || showConnect) && !isDisabled && (
          <ConnectStoreForm
            agentId={agent.id}
            onCancel={feeds.length > 0 ? () => setShowConnect(false) : undefined}
            onConnected={async () => {
              setShowConnect(false);
              await load();
            }}
          />
        )}
        {feeds.length === 0 && isDisabled && <div className="text-sm text-gray-500">{t('agentProducts.noStores')}</div>}
      </section>

      {otherSources.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-base font-semibold">{t('agentProducts.importsHeading')}</h3>
          {otherSources.map((s) => (
            <ImportSourceRow
              key={s.source}
              agentId={agent.id}
              source={s}
              label={sourceLabel(s.source)}
              isDisabled={isDisabled}
              onChanged={async () => {
                await load();
                setRefreshKey((k) => k + 1);
              }}
            />
          ))}
        </section>
      )}

      <ProductsList agentId={agent.id} total={total} sources={listSources} sourceLabel={sourceLabel} refreshKey={refreshKey} locale={locale} />
    </div>
  );
};

const inputClass = 'w-full border rounded px-2 py-1.5 text-sm dark:bg-gray-900 dark:border-gray-700';

const ConnectStoreForm: React.FC<{ agentId: string; onConnected: () => void; onCancel?: () => void }> = ({ agentId, onConnected, onCancel }) => {
  const { t } = useTranslation();
  const storeError = useStoreError();
  const [kind, setKind] = useState<ProductFeedKind>('woocommerce');
  const isWoo = kind === 'woocommerce';
  const [url, setUrl] = useState('');
  const [consumerKey, setConsumerKey] = useState('');
  const [consumerSecret, setConsumerSecret] = useState('');
  const [refreshHours, setRefreshHours] = useState(24);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const r = await httpCreateProductFeed(agentId, {
        kind,
        url: url.trim(),
        ...(isWoo ? { consumerKey: consumerKey.trim(), consumerSecret: consumerSecret.trim() } : {}),
        refreshHours,
      });
      toast.success(t('agentProducts.connectedToast').replace('{n}', String(r.data?.check?.products ?? 0)));
      setConsumerSecret('');
      onConnected();
    } catch (err) {
      setError(storeError(errorCode(err), errorText(err)));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="border rounded-lg p-4 space-y-3" data-testid="connect-store-form">
      <div>
        <div className="font-semibold text-sm">{t(isWoo ? 'agentProducts.connectTitle' : 'agentProducts.connectTitleFeed')}</div>
        <div className="text-xs text-gray-600">{t(isWoo ? 'agentProducts.connectIntro' : 'agentProducts.connectIntroFeed')}</div>
      </div>
      <label className="block max-w-xs">
        <span className="block text-xs font-semibold text-gray-600 mb-1">{t('agentProducts.sourceType')}</span>
        <select className={inputClass} value={kind} onChange={(e) => { setKind(e.target.value as ProductFeedKind); setError(''); }} disabled={busy} data-testid="store-kind">
          <option value="woocommerce">WooCommerce</option>
          <option value="google-merchant">{t('agentProducts.kindFeed')}</option>
        </select>
      </label>
      <label className="block">
        <span className="block text-xs font-semibold text-gray-600 mb-1">{t(isWoo ? 'agentProducts.storeUrl' : 'agentProducts.feedUrl')}</span>
        <input className={inputClass} value={url} onChange={(e) => setUrl(e.target.value)} placeholder={isWoo ? 'https://shop.example.com' : 'https://shop.example.com/feeds/google-merchant.xml'} required disabled={busy} />
      </label>
      {isWoo && (
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="block text-xs font-semibold text-gray-600 mb-1">{t('agentProducts.consumerKey')}</span>
            <input className={classNames(inputClass, 'font-mono')} value={consumerKey} onChange={(e) => setConsumerKey(e.target.value)} placeholder="ck_…" required autoComplete="off" disabled={busy} />
          </label>
          <label className="block">
            <span className="block text-xs font-semibold text-gray-600 mb-1">{t('agentProducts.consumerSecret')}</span>
            <input className={classNames(inputClass, 'font-mono')} type="password" value={consumerSecret} onChange={(e) => setConsumerSecret(e.target.value)} placeholder="cs_…" required autoComplete="new-password" disabled={busy} />
          </label>
        </div>
      )}
      <label className="block max-w-xs">
        <span className="block text-xs font-semibold text-gray-600 mb-1">{t('agentProducts.refreshEvery')}</span>
        <RefreshSelect value={refreshHours} onChange={setRefreshHours} disabled={busy} />
      </label>
      {isWoo && (
        <details className="text-xs text-gray-600">
          <summary className="cursor-pointer text-brand-500">{t('agentProducts.keyHelpTitle')}</summary>
          <ol className="list-decimal pl-5 mt-1 space-y-0.5">
            <li>{t('agentProducts.keyHelpStep1')}</li>
            <li>{t('agentProducts.keyHelpStep2')}</li>
            <li>{t('agentProducts.keyHelpStep3')}</li>
            <li>{t('agentProducts.keyHelpStep4')}</li>
          </ol>
        </details>
      )}
      {error && (
        <div className="rounded border border-red-200 bg-red-50 p-2 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200" role="alert">
          {error}
        </div>
      )}
      <div className="flex items-center gap-2">
        <button type="submit" disabled={busy} className="rounded bg-brand-500 hover:bg-brand-600 text-white px-4 py-1.5 text-sm disabled:opacity-50">
          {busy ? t('agentProducts.checking') : t('agentProducts.connect')}
        </button>
        {onCancel && (
          <button type="button" onClick={onCancel} className="text-sm text-gray-600 hover:underline" disabled={busy}>
            {t('agentProducts.cancel')}
          </button>
        )}
      </div>
    </form>
  );
};

const RefreshSelect: React.FC<{ value: number; onChange: (h: number) => void; disabled?: boolean }> = ({ value, onChange, disabled }) => {
  const { t } = useTranslation();
  const choices = REFRESH_CHOICES.includes(value) ? REFRESH_CHOICES : [...REFRESH_CHOICES, value].sort((a, b) => a - b);
  const label = (h: number) =>
    h === 168
      ? t('agentProducts.everyWeek')
      : h === 24
        ? t('agentProducts.everyDay')
        : h % 24 === 0
          ? t('agentProducts.everyDays').replace('{n}', String(h / 24))
          : t('agentProducts.everyHours').replace('{n}', String(h));
  return (
    <select className={inputClass} value={value} onChange={(e) => onChange(Number(e.target.value))} disabled={disabled}>
      {choices.map((h) => (
        <option key={h} value={h}>
          {label(h)}
        </option>
      ))}
    </select>
  );
};

const ChangesSelect: React.FC<{ value: number; onChange: (minutes: number) => void; disabled?: boolean }> = ({ value, onChange, disabled }) => {
  const { t } = useTranslation();
  const choices = CHANGES_CHOICES.includes(value) ? CHANGES_CHOICES : [...CHANGES_CHOICES, value].sort((a, b) => a - b);
  const label = (m: number) =>
    m === 0
      ? t('agentProducts.changesOff')
      : m === 60
        ? t('agentProducts.everyHour')
        : m % 60 === 0
          ? t('agentProducts.everyHours').replace('{n}', String(m / 60))
          : t('agentProducts.everyMinutes').replace('{n}', String(m));
  return (
    <select className={inputClass} value={value} onChange={(e) => onChange(Number(e.target.value))} disabled={disabled}>
      {choices.map((m) => (
        <option key={m} value={m}>
          {label(m)}
        </option>
      ))}
    </select>
  );
};

const FeedStatus: React.FC<{ feed: ProductFeed }> = ({ feed }) => {
  const { t } = useTranslation();
  const running = feed.running || feed.status === 'running' || feed.status === 'pending';
  const [cls, key] = running
    ? ['bg-brand-50 text-brand-600', 'agentProducts.statusRunning']
    : !feed.enabled
      ? ['bg-gray-100 text-gray-600', 'agentProducts.statusPaused']
      : feed.status === 'error'
        ? ['bg-red-50 text-red-700', 'agentProducts.statusError']
        : ['bg-green-50 text-green-700', 'agentProducts.statusOk'];
  return (
    <span className={classNames('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium', cls)}>
      {running && <span className="inline-block h-1.5 w-1.5 rounded-full bg-brand-500 animate-pulse" aria-hidden />}
      {t(key)}
    </span>
  );
};

// onStarted: a refresh was accepted. The run starts on the server a moment
// later, so a reload right away can still read the previous status; the
// panel shows it running (and keeps polling) until the server says it ended.
const FeedCard: React.FC<{ agentId: string; feed: ProductFeed; isDisabled?: boolean; onChanged: () => void; onStarted: (feed: ProductFeed) => void }> = ({ agentId, feed, isDisabled, onChanged, onStarted }) => {
  const { t, locale } = useTranslation();
  const storeError = useStoreError();
  const [busy, setBusy] = useState(false);
  const [editingKey, setEditingKey] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const running = feed.running || feed.status === 'running' || feed.status === 'pending';

  const act = async (fn: () => Promise<unknown>, success?: string) => {
    setBusy(true);
    try {
      await fn();
      if (success) toast.success(success);
      onChanged();
    } catch (e) {
      toast.error(storeError(errorCode(e), errorText(e)));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="border rounded-lg p-3 space-y-2" data-testid="product-feed">
      <div className="flex items-start justify-between gap-2 flex-wrap">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-sm break-all">{hostOf(feed.url)}</span>
            <FeedStatus feed={feed} />
          </div>
          <div className="text-xs text-gray-500">
            {feed.kind === 'google-merchant' ? t('agentProducts.kindFeed') : `WooCommerce · ${t('agentProducts.keyEnding').replace('{hint}', feed.keyHint || '…')}`}
          </div>
        </div>
        {!isDisabled && (
          <div className="flex items-center gap-3 text-sm">
            <button
              disabled={busy || running || !feed.enabled}
              onClick={async () => {
                setBusy(true);
                try {
                  const r = await httpRunProductFeed(agentId, feed.id);
                  toast.success(t('agentProducts.refreshStarted'));
                  onStarted(r.data?.feed || feed);
                } catch (e) {
                  toast.error(storeError(errorCode(e), errorText(e)));
                } finally {
                  setBusy(false);
                }
              }}
              className="text-brand-500 hover:underline disabled:opacity-40 disabled:no-underline">
              {t('agentProducts.refreshNow')}
            </button>
            <button disabled={busy} onClick={() => setEditingKey((v) => !v)} className="text-gray-700 hover:underline disabled:opacity-40">
              {t(feed.kind === 'google-merchant' ? 'agentProducts.changeUrl' : 'agentProducts.changeKey')}
            </button>
            <button disabled={busy} onClick={() => act(() => httpUpdateProductFeed(agentId, feed.id, { enabled: !feed.enabled }))} className="text-gray-700 hover:underline disabled:opacity-40">
              {feed.enabled ? t('agentProducts.pause') : t('agentProducts.resume')}
            </button>
            <button disabled={busy || running} onClick={() => setConfirmDelete(true)} className="text-red-500 hover:underline disabled:opacity-40">
              {t('agentProducts.disconnect')}
            </button>
          </div>
        )}
      </div>

      <div className="text-xs text-gray-600 space-y-0.5">
        {feed.lastSuccessAt && (
          <div>
            {t('agentProducts.lastRefresh')
              .replace('{date}', formatDate(feed.lastSuccessAt, locale))
              .replace('{n}', String(feed.lastRun?.products ?? 0))}
          </div>
        )}
        {feed.enabled && feed.nextRunAt && !running && <div>{t('agentProducts.nextRefresh').replace('{date}', formatDate(feed.nextRunAt, locale))}</div>}
        {feed.enabled && feed.incrementalMinutes > 0 && feed.lastIncremental && !feed.lastIncremental.error && (
          <div data-testid="product-feed-changes">
            {t('agentProducts.lastChanges')
              .replace('{date}', formatDate(feed.lastIncremental.at, locale))
              .replace('{changed}', String(feed.lastIncremental.changed))
              .replace('{removed}', String(feed.lastIncremental.removed))}
          </div>
        )}
        {feed.enabled && feed.incrementalMinutes > 0 && feed.lastIncremental?.error && (
          <div className="text-amber-700">
            {feed.lastIncremental.errorCode === 'NO_MODIFIED_FILTER'
              ? t('agentProducts.changesUnsupported')
              : t('agentProducts.changesFailed').replace('{date}', formatDate(feed.lastIncremental.at, locale))}
          </div>
        )}
        {!isDisabled && (
          <label className="flex items-center gap-2">
            <span>{t('agentProducts.refreshEvery')}</span>
            <div className="w-40">
              <RefreshSelect value={feed.refreshHours} disabled={busy} onChange={(h) => act(() => httpUpdateProductFeed(agentId, feed.id, { refreshHours: h }))} />
            </div>
          </label>
        )}
        {!isDisabled && feed.kind === 'woocommerce' && (
          <label className="flex items-center gap-2">
            <span>{t('agentProducts.changesEvery')}</span>
            <div className="w-40">
              <ChangesSelect
                value={feed.incrementalMinutes ?? 15}
                disabled={busy}
                onChange={(m) => act(() => httpUpdateProductFeed(agentId, feed.id, { incrementalMinutes: m }))}
              />
            </div>
          </label>
        )}
      </div>

      {feed.status === 'error' && feed.lastError && !running && (
        <div className="rounded border border-red-200 bg-red-50 p-2 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200">
          <div className="font-semibold">{t('agentProducts.lastRunFailed').replace('{date}', formatDate(feed.lastRunAt, locale))}</div>
          <div>{storeError(feed.lastErrorCode, feed.lastError)}</div>
          {feed.lastSuccessAt && <div className="mt-1 opacity-80">{t('agentProducts.keptProducts')}</div>}
        </div>
      )}

      {editingKey && !isDisabled && <ChangeKeyForm agentId={agentId} feed={feed} onDone={() => { setEditingKey(false); onChanged(); }} />}

      {confirmDelete && (
        <DisconnectDialog
          feed={feed}
          onCancel={() => setConfirmDelete(false)}
          onConfirm={(keepProducts) => {
            setConfirmDelete(false);
            act(() => httpDeleteProductFeed(agentId, feed.id, keepProducts), t('agentProducts.disconnectedToast'));
          }}
        />
      )}
    </div>
  );
};

const ChangeKeyForm: React.FC<{ agentId: string; feed: ProductFeed; onDone: () => void }> = ({ agentId, feed, onDone }) => {
  const { t } = useTranslation();
  const storeError = useStoreError();
  const [url, setUrl] = useState(feed.url);
  const [consumerKey, setConsumerKey] = useState('');
  const [consumerSecret, setConsumerSecret] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const body: { url?: string; consumerKey?: string; consumerSecret?: string } = {};
      if (url.trim() && url.trim() !== feed.url) body.url = url.trim();
      if (consumerKey.trim() || consumerSecret.trim()) {
        body.consumerKey = consumerKey.trim();
        body.consumerSecret = consumerSecret.trim();
      }
      if (!Object.keys(body).length) return onDone();
      await httpUpdateProductFeed(agentId, feed.id, body);
      toast.success(t('agentProducts.keyUpdatedToast'));
      onDone();
    } catch (err) {
      setError(storeError(errorCode(err), errorText(err)));
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={submit} className="border-t pt-2 space-y-2">
      <input className={inputClass} value={url} onChange={(e) => setUrl(e.target.value)} aria-label={t(feed.kind === 'google-merchant' ? 'agentProducts.feedUrl' : 'agentProducts.storeUrl')} disabled={busy} />
      {feed.kind === 'woocommerce' && <div className="grid gap-2 sm:grid-cols-2">
        <input className={classNames(inputClass, 'font-mono')} value={consumerKey} onChange={(e) => setConsumerKey(e.target.value)} placeholder={t('agentProducts.consumerKey')} autoComplete="off" disabled={busy} />
        <input className={classNames(inputClass, 'font-mono')} type="password" value={consumerSecret} onChange={(e) => setConsumerSecret(e.target.value)} placeholder={t('agentProducts.consumerSecret')} autoComplete="new-password" disabled={busy} />
      </div>}
      {error && <div className="text-xs text-red-700" role="alert">{error}</div>}
      <div className="flex gap-2">
        <button type="submit" disabled={busy} className="rounded bg-brand-500 hover:bg-brand-600 text-white px-3 py-1 text-sm disabled:opacity-50">
          {busy ? t('agentProducts.checking') : t('agentProducts.save')}
        </button>
        <button type="button" onClick={onDone} disabled={busy} className="text-sm text-gray-600 hover:underline">
          {t('agentProducts.cancel')}
        </button>
      </div>
    </form>
  );
};

const DisconnectDialog: React.FC<{ feed: ProductFeed; onCancel: () => void; onConfirm: (keepProducts: boolean) => void }> = ({ feed, onCancel, onConfirm }) => {
  const { t } = useTranslation();
  const [deleteProducts, setDeleteProducts] = useState(true);
  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50" role="dialog" aria-label={t('agentProducts.disconnectTitle')}>
      <div className="bg-white dark:bg-gray-900 rounded-xl p-5 w-[460px] max-w-[90%] space-y-3">
        <h3 className="text-lg font-semibold">{t('agentProducts.disconnectTitle')}</h3>
        <p className="text-sm text-gray-700 dark:text-gray-300">{t('agentProducts.disconnectBody').replace('{store}', hostOf(feed.url))}</p>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={deleteProducts} onChange={(e) => setDeleteProducts(e.target.checked)} />
          {t('agentProducts.disconnectDeleteProducts')}
        </label>
        <div className="flex justify-end gap-2 pt-2">
          <button onClick={onCancel} className="border rounded px-4 py-2 text-sm hover:bg-gray-100 dark:hover:bg-gray-800">
            {t('agentProducts.cancel')}
          </button>
          <button onClick={() => onConfirm(!deleteProducts)} className="bg-red-600 hover:bg-red-500 text-white rounded px-4 py-2 text-sm">
            {t('agentProducts.disconnect')}
          </button>
        </div>
      </div>
    </div>
  );
};

// A catalogue source that is not a connected store: imports through the API,
// or what a disconnected store left behind.
const ImportSourceRow: React.FC<{ agentId: string; source: ProductCatalogSource; label: string; isDisabled?: boolean; onChanged: () => void }> = ({ agentId, source, label, isDisabled, onChanged }) => {
  const { t, locale } = useTranslation();
  const r = source.lastResult;
  return (
    <div className="border rounded-lg p-3 text-xs space-y-1">
      <div className="flex items-center justify-between gap-2">
        <div>
          <span className="font-semibold text-sm">{label}</span>
          <span className="text-gray-500"> · {t('agentProducts.productsCount').replace('{n}', String(source.itemCount))}</span>
        </div>
        {!isDisabled && (
          <button
            onClick={async () => {
              if (!confirm(t('agentProducts.deleteSourceConfirm').replace('{n}', String(source.itemCount)).replace('{source}', label))) return;
              try {
                await httpDeleteAgentProducts(agentId, source.source);
                toast.success(t('agentProducts.deletedToast'));
                onChanged();
              } catch (e) {
                toast.error(errorText(e));
              }
            }}
            className="text-red-500 hover:underline"
          >
            {t('agentProducts.deleteProducts')}
          </button>
        )}
      </div>
      {source.lastImportAt && (
        <div className="text-gray-600">
          {t('agentProducts.lastImport')
            .replace('{date}', formatDate(source.lastImportAt, locale))
            .replace('{created}', String(r.created))
            .replace('{updated}', String(r.updated))
            .replace('{removed}', String(r.removed))
            .replace('{rejected}', String(r.rejected))}
        </div>
      )}
      {source.rejectedRows.length > 0 && (
        <details>
          <summary className="cursor-pointer text-amber-700">{t('agentProducts.rejectedRows').replace('{n}', String(r.rejected))}</summary>
          <ul className="mt-1 space-y-0.5 font-mono">
            {source.rejectedRows.map((row, i) => (
              <li key={i}>
                {row.row ? `#${row.row} ` : ''}
                {row.externalId ? `${row.externalId}: ` : ''}
                {row.error}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
};

const ProductsList: React.FC<{ agentId: string; total: number; sources: string[]; sourceLabel: (s: string) => string; refreshKey: number; locale: string }> = ({ agentId, total, sources, sourceLabel, refreshKey, locale }) => {
  const { t } = useTranslation();
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const [includeRemoved, setIncludeRemoved] = useState(false);
  // '' = every source. Falls back to all when the chosen source goes away
  // (its products deleted, its store disconnected).
  const [sourceFilter, setSourceFilter] = useState('');
  const source = sources.includes(sourceFilter) ? sourceFilter : '';
  const [offset, setOffset] = useState(0);
  const [items, setItems] = useState<AgentProduct[]>([]);
  const [found, setFound] = useState(0);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setQuery(q.trim());
      setOffset(0);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [q]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    httpListAgentProducts(agentId, { q: query || undefined, source: source || undefined, includeRemoved, limit: PAGE_SIZE, offset })
      .then((r) => {
        if (cancelled) return;
        setItems(Array.isArray(r.data?.items) ? r.data.items : []);
        setFound(r.data?.total || 0);
      })
      .catch((e) => {
        if (!cancelled) toast.error(`${t('agentProducts.loadFailed')} ${errorText(e)}`);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [agentId, query, source, includeRemoved, offset, refreshKey, t]);

  if (total === 0 && !query && !includeRemoved && !source) {
    return (
      <section className="space-y-1">
        <h3 className="text-base font-semibold">{t('agentProducts.productsHeading')}</h3>
        <div className="text-sm text-gray-500">{t('agentProducts.noProducts')}</div>
      </section>
    );
  }

  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <h3 className="text-base font-semibold">
          {t('agentProducts.productsHeading')} <span className="text-sm font-normal text-gray-500">({total})</span>
        </h3>
        <div className="flex items-center gap-3">
          {sources.length > 1 && (
            <select
              className="border rounded px-2 py-1.5 text-sm dark:bg-gray-900 dark:border-gray-700 max-w-48"
              value={source}
              onChange={(e) => { setSourceFilter(e.target.value); setOffset(0); }}
              aria-label={t('agentProducts.filterSource')}
              data-testid="products-source-filter"
            >
              <option value="">{t('agentProducts.allSources')}</option>
              {sources.map((s) => (
                <option key={s} value={s}>{sourceLabel(s)}</option>
              ))}
            </select>
          )}
          <label className="flex items-center gap-1 text-xs text-gray-600 whitespace-nowrap">
            <input type="checkbox" checked={includeRemoved} onChange={(e) => { setIncludeRemoved(e.target.checked); setOffset(0); }} />
            {t('agentProducts.showRemoved')}
          </label>
          <input className="w-72 border rounded px-2 py-1.5 text-sm dark:bg-gray-900 dark:border-gray-700" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('agentProducts.searchPlaceholder')} aria-label={t('agentProducts.searchPlaceholder')} />
        </div>
      </div>
      <div className="border rounded overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-gray-50 dark:bg-gray-800">
            <tr>
              <th className="text-left p-2">{t('agentProducts.colProduct')}</th>
              <th className="text-left p-2 w-48">{t('agentProducts.colCategory')}</th>
              <th className="text-right p-2 w-32">{t('agentProducts.colPrice')}</th>
              <th className="text-left p-2 w-28">{t('agentProducts.colStock')}</th>
              <th className="text-left p-2 w-36">{t('agentProducts.colSource')}</th>
            </tr>
          </thead>
          <tbody>
            {loading && items.length === 0 && (
              <tr><td colSpan={5} className="p-3 text-gray-500">{t('agentProducts.loading')}</td></tr>
            )}
            {!loading && items.length === 0 && (
              <tr><td colSpan={5} className="p-3 text-gray-500">{t('agentProducts.nothingFound')}</td></tr>
            )}
            {items.map((p) => (
              <tr key={p._id} className={classNames('border-t align-top', p.removedAt && 'opacity-50')}>
                <td className="p-2">
                  {p.url ? (
                    <a href={p.url} target="_blank" rel="noopener noreferrer" className="text-brand-500 hover:underline">{p.name}</a>
                  ) : (
                    p.name
                  )}
                  <div className="text-gray-500">{[p.brand, p.model || p.sku].filter(Boolean).join(' · ')}</div>
                </td>
                <td className="p-2 text-gray-600">{p.category}</td>
                <td className="p-2 text-right whitespace-nowrap">
                  {p.price === null ? (
                    <span className="text-gray-400">{t('agentProducts.noPrice')}</span>
                  ) : (
                    <>
                      <div>{formatPrice(p.price, p.currency, locale)}</div>
                      {p.oldPrice !== null && <div className="text-gray-400 line-through">{formatPrice(p.oldPrice, p.currency, locale)}</div>}
                    </>
                  )}
                </td>
                <td className="p-2">
                  {p.removedAt ? (
                    <span className="text-gray-500">{t('agentProducts.removed')}</span>
                  ) : p.available ? (
                    <span className="text-green-700">{t('agentProducts.inStock')}</span>
                  ) : (
                    <span className="text-amber-700">{t('agentProducts.outOfStock')}</span>
                  )}
                </td>
                <td className="p-2 text-gray-500 break-all">{sourceLabel(p.source)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {found > PAGE_SIZE && (
        <div className="flex items-center justify-between text-xs text-gray-600">
          <span>
            {t('agentProducts.pageInfo')
              .replace('{from}', String(offset + 1))
              .replace('{to}', String(Math.min(offset + PAGE_SIZE, found)))
              .replace('{total}', String(found))}
          </span>
          <div className="flex gap-3">
            <button disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))} className="hover:underline disabled:opacity-40">
              {t('agentProducts.prevPage')}
            </button>
            <button disabled={offset + PAGE_SIZE >= found} onClick={() => setOffset(offset + PAGE_SIZE)} className="hover:underline disabled:opacity-40">
              {t('agentProducts.nextPage')}
            </button>
          </div>
        </div>
      )}
    </section>
  );
};
