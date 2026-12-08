import { expect, Page, Route, test } from '@playwright/test';

// Agent Settings > Products against an in-memory fake of the catalogue and
// product-feed API: connecting a WooCommerce store (refused key, then a good
// one), the refresh the panel follows until it ends, the product list and its
// search, disconnecting, and the read-only view for someone who does not own
// the agent.

const USER_ID = 'e2e-user';
const AGENT_ID = 'e2eagent0000000000000002';
const APP = { _id: 'e2eapp000000000000000002', displayName: 'E2E Store App' };
const GOOD_SECRET = 'cs_good_secret_value';

type Feed = Record<string, unknown> & { id: string; status: string; running: boolean };
type Product = Record<string, unknown> & { _id: string; name: string; sku: string; removedAt: string | null };

const PRODUCTS: Product[] = [
  { _id: 'p1', source: 'feed-f1', externalId: '10', name: 'Холодильник Samsung RB38T600FSA/UA', sku: 'RB38T600FSA/UA', category: 'Велика техніка > Холодильники', price: 15499, oldPrice: 17999, currency: 'UAH', available: true, url: 'https://shop.example/p/rb38', removedAt: null },
  { _id: 'p2', source: 'feed-f1', externalId: '12', name: 'Холодильник Beko RCSA270K20W', sku: 'RCSA270K20W', category: 'Велика техніка > Холодильники', price: 9999, oldPrice: null, currency: 'UAH', available: false, url: 'https://shop.example/p/beko', removedAt: null },
  { _id: 'p3', source: 'feed-f1', externalId: '14', name: 'Холодильник LG GA-B509CQSL', sku: 'GA-B509CQSL', category: 'Велика техніка > Холодильники', price: 21999, oldPrice: null, currency: 'UAH', available: false, url: 'https://shop.example/p/lg', removedAt: '2026-11-26T10:00:00.000Z' },
];

// A product imported through the API rather than from a store.
const API_PRODUCT: Product = { _id: 'a1', source: 'api', externalId: 'k1', name: 'Чайник Tefal KO2408', sku: 'KO2408', category: 'Дрібна техніка', price: 1299, oldPrice: null, currency: 'UAH', available: true, url: 'https://shop.example/p/ko2408', removedAt: null };

async function fakeBackend(page: Page, opts: { owner?: string; apiImport?: boolean } = {}) {
  const agent = { id: AGENT_ID, address: '0x0000000000000000000000000000000000000002', ownerId: opts.owner || USER_ID, ownerAppId: APP._id, originAppId: APP._id, originAppName: APP.displayName, botInstancesCount: 0, displayName: 'Store Agent', avatarUrl: '', bio: '', prompt: '', llmModel: '', responseMode: 'always', responseProbability: 1, cooldownSec: 0, soulMd: '', heartbeat: { enabled: false, schedule: '', prompt: '' }, flowsYaml: '', flows: [], visibility: 'private', totalSiteSourceSize: 0 };
  let feeds: Feed[] = [];
  let products: Product[] = opts.apiImport ? [{ ...API_PRODUCT }] : [];
  const notFromStore = () => products.filter((p) => p.source !== 'feed-f1');
  // GETs of the feed list until a started run reads as finished.
  let runPolls = 0;
  const calls: Array<{ method: string; path: string; query: Record<string, string>; body: unknown }> = [];
  const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

  const finishRunIfDue = () => {
    for (const f of feeds) {
      if (f.running && runPolls-- <= 0) {
        Object.assign(f, { running: false, status: 'ok', lastSuccessAt: '2026-11-27T10:00:00.000Z', lastRunAt: '2026-11-27T10:00:00.000Z', nextRunAt: '2026-11-28T10:00:00.000Z', lastRun: { products: 3, pages: 1, ms: 500 } });
        // The changes check that followed the refresh.
        Object.assign(f, { syncedThrough: '2026-11-27T10:15:00.000Z', nextIncrementalAt: '2026-11-27T10:30:00.000Z', lastIncremental: { at: '2026-11-27T10:15:00.000Z', changed: 2, removed: 1, ms: 300, error: '', errorCode: '' } });
        products = [...notFromStore(), ...PRODUCTS.map((p) => ({ ...p }))];
      }
    }
  };

  await page.route(
    (url) => /^\/v[12]\//.test(url.pathname),
    async (route) => {
      const req = route.request();
      const url = new URL(req.url());
      const { pathname } = url;
      const method = req.method();
      const body = req.postDataJSON?.() ?? null;
      calls.push({ method, path: pathname, query: Object.fromEntries(url.searchParams), body });
      const base = `/v2/agents/${AGENT_ID}`;
      if (pathname === '/v1/apps/get-config') return json(route, appConfig);
      if (pathname === '/v1/users/me') return json(route, me);
      if (pathname === '/v1/apps') return json(route, { apps: [APP], total: 1 });
      if (pathname === '/v2/agents' && method === 'GET') return json(route, { ok: true, total: 1, items: [agent] });
      if (pathname === base && method === 'GET') return json(route, { ok: true, agent });
      if (pathname === `${base}/bot-instances`) return json(route, { ok: true, items: [] });
      if (pathname === `${base}/knowledge`) return json(route, { ok: true, pages: 0, docs: 0, chunks: 0, missing: { pages: 0, docs: 0, examples: [] }, lastIndexedAt: null, indexAvailable: true });

      if (pathname === `${base}/product-feeds` && method === 'GET') {
        finishRunIfDue();
        return json(route, { ok: true, feeds });
      }
      if (pathname === `${base}/product-feeds` && method === 'POST') {
        const b = body as { consumerSecret: string; url: string; refreshHours: number; incrementalMinutes?: number };
        const isFeed = (body as { kind: string }).kind === 'google-merchant';
        if (!isFeed && b.consumerSecret !== GOOD_SECRET) return json(route, { error: 'The store refused the API key.', code: 'STORE_AUTH' }, 422);
        const feed: Feed = { id: 'f1', kind: isFeed ? 'google-merchant' : 'woocommerce', url: 'https://shop.example', keyHint: isFeed ? '' : '…abcd', currency: '', enabled: true, refreshHours: b.refreshHours, incrementalMinutes: isFeed ? 0 : b.incrementalMinutes ?? 15, nextIncrementalAt: null, syncedThrough: null, lastIncremental: null, source: 'feed-f1', status: 'pending', running: true, nextRunAt: null, lastRunAt: null, lastSuccessAt: null, lastError: '', lastErrorCode: '', lastRun: null };
        feeds = [feed];
        runPolls = 1;
        return json(route, { ok: true, feed, check: { products: 3, currency: 'UAH' } }, 201);
      }
      const feedMatch = pathname.match(new RegExp(`^${base}/product-feeds/(\\w+)(/run)?$`));
      if (feedMatch) {
        const feed = feeds.find((f) => f.id === feedMatch[1]);
        if (!feed) return json(route, { error: 'Feed not found', code: 'FEED_NOT_FOUND' }, 404);
        if (feedMatch[2] && method === 'POST') {
          // The run starts a moment later: the stored status still reads ok.
          runPolls = 1;
          Object.assign(feed, { running: true });
          return json(route, { ok: true, feed: { ...feed, status: 'ok', running: false } }, 202);
        }
        if (method === 'PATCH') {
          Object.assign(feed, body as object);
          return json(route, { ok: true, feed });
        }
        if (method === 'DELETE') {
          feeds = feeds.filter((f) => f !== feed);
          const keep = url.searchParams.get('keepProducts') === 'true';
          const deleted = keep ? 0 : products.length - notFromStore().length;
          if (!keep) products = notFromStore();
          return json(route, { ok: true, productsDeleted: deleted });
        }
      }
      if (pathname === `${base}/products/status`) {
        const live = products.filter((p) => !p.removedAt);
        const sources = Array.from(new Set(live.map((p) => String(p.source)))).map((source) => {
          const n = live.filter((p) => p.source === source).length;
          return { source, status: 'ok', itemCount: n, lastImportAt: '2026-11-27T10:00:00.000Z', lastResult: { received: n, created: n, updated: 0, unchanged: 0, removed: 0, rejected: 0 }, rejectedRows: [], lastError: '' };
        });
        return json(route, { ok: true, total: live.length, sources });
      }
      if (pathname === `${base}/products` && method === 'GET') {
        const q = (url.searchParams.get('q') || '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
        const source = url.searchParams.get('source');
        const includeRemoved = url.searchParams.get('includeRemoved') === 'true';
        const items = products.filter((p) => (includeRemoved || !p.removedAt) && (!source || p.source === source) && (!q || `${p.name}${p.sku}`.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '').includes(q)));
        return json(route, { ok: true, total: items.length, items });
      }
      return json(route, { ok: true, items: [], total: 0 });
    },
  );

  await page.addInitScript(() => {
    localStorage.setItem('token-538', 'e2e-token');
    localStorage.setItem('refreshToken-538', 'e2e-refresh');
  });
  return { calls };
}

const appConfig = {
  result: { _id: 'e2e-app', displayName: 'Ethora Test App', afterLoginPage: '/app/admin/apps', appTagline: 'Playwright products', primaryColor: '#0052CD', signonOptions: ['email'], availableMenuItems: { chats: true, profile: true, settings: true }, defaultRooms: [], isBaseApp: true, isAllowedNewAppCreate: true, usersCanFree: true, stats: {} },
};
const me = {
  token: 'e2e-token',
  refreshToken: 'e2e-refresh',
  user: { _id: USER_ID, appId: 'e2e-app', firstName: 'E2E', lastName: 'Owner', email: 'e2e@example.com', xmppUsername: `e2e-app_${USER_ID}`, xmppPassword: 'x', isAgreeWithTerms: true, isSuperAdmin: {} },
};

const openProducts = (page: Page) => page.goto(`/app/admin/agents/${AGENT_ID}/settings?tab=Products`);

test.describe('Agent Settings > Products', () => {
  test('connecting a WooCommerce store: a refused key says why, a good one imports and lists the products', async ({ page }) => {
    const { calls } = await fakeBackend(page);
    await openProducts(page);
    const form = page.getByTestId('connect-store-form');
    await expect(form).toBeVisible();
    await expect(page.getByText(/No products yet/)).toBeVisible();

    await form.getByPlaceholder('https://shop.example.com').fill('shop.example');
    await form.getByPlaceholder('ck_…').fill('ck_1234567890abcd');
    await form.getByPlaceholder('cs_…').fill('cs_wrong');
    await form.getByRole('button', { name: 'Connect' }).click();
    await expect(form.getByRole('alert')).toContainText('Read permission');

    await form.getByPlaceholder('cs_…').fill(GOOD_SECRET);
    await form.getByRole('button', { name: 'Connect' }).click();
    const card = page.getByTestId('product-feed');
    await expect(card).toContainText('shop.example');
    await expect(card).toContainText('key …abcd');
    await expect(card.getByText('Up to date')).toBeVisible({ timeout: 15000 });
    await expect(card).toContainText('3 products');

    const create = calls.filter((c) => c.method === 'POST' && c.path.endsWith('/product-feeds')).at(-1);
    expect(create?.body).toMatchObject({ kind: 'woocommerce', url: 'shop.example', consumerKey: 'ck_1234567890abcd', consumerSecret: GOOD_SECRET, refreshHours: 24 });

    const list = page.getByTestId('agent-products');
    await expect(list.getByRole('link', { name: 'Холодильник Samsung RB38T600FSA/UA' })).toHaveAttribute('href', 'https://shop.example/p/rb38');
    await expect(list.locator('tbody tr', { hasText: 'Beko' })).toContainText('Out of stock');
    await expect(list.locator('tbody tr', { hasText: 'Samsung' })).toContainText('17,999');
    await expect(list.locator('tbody tr', { hasText: 'LG GA-B509' })).toHaveCount(0);
  });

  test('connecting a Google Merchant feed asks for the address only', async ({ page }) => {
    const { calls } = await fakeBackend(page);
    await openProducts(page);
    await page.getByTestId('store-kind').selectOption('google-merchant');
    await expect(page.getByLabel('Consumer key')).toHaveCount(0);
    await page.getByLabel('Feed address').fill('https://shop.example/feeds/google-merchant.xml');
    await page.getByRole('button', { name: 'Connect', exact: true }).click();
    await expect(page.getByTestId('product-feed')).toContainText('Google Merchant feed');
    await expect(page.getByTestId('product-feed')).not.toContainText('Check for changes');
    const post = calls.find((c) => c.method === 'POST' && c.path.endsWith('/product-feeds'));
    expect(post?.body).toEqual({ kind: 'google-merchant', url: 'https://shop.example/feeds/google-merchant.xml', refreshHours: 24 });
  });

  test('search, removed products, refresh and disconnect', async ({ page }) => {
    const { calls } = await fakeBackend(page);
    await openProducts(page);
    const form = page.getByTestId('connect-store-form');
    await form.getByPlaceholder('https://shop.example.com').fill('https://shop.example');
    await form.getByPlaceholder('ck_…').fill('ck_1234567890abcd');
    await form.getByPlaceholder('cs_…').fill(GOOD_SECRET);
    await form.getByRole('button', { name: 'Connect' }).click();
    const card = page.getByTestId('product-feed');
    await expect(card.getByText('Up to date')).toBeVisible({ timeout: 15000 });

    const list = page.getByTestId('agent-products');
    await page.getByPlaceholder('Search by name, model or SKU').fill('rb38-t600');
    await expect(list.locator('tbody tr')).toHaveCount(1);
    await expect(list.locator('tbody tr')).toContainText('Samsung');
    expect(calls.some((c) => c.path.endsWith('/products') && c.query.q === 'rb38-t600')).toBe(true);

    await page.getByPlaceholder('Search by name, model or SKU').fill('');
    await page.getByLabel('Show removed').check();
    await expect(list.locator('tbody tr', { hasText: 'LG GA-B509' })).toContainText('Removed');
    await page.getByLabel('Show removed').uncheck();

    // The run starts on the server a moment later; the card shows it running
    // right away and settles when the server says it ended.
    await card.getByRole('button', { name: 'Refresh now' }).click();
    await expect(card.getByText('Refreshing')).toBeVisible();
    await expect(card.getByText('Up to date')).toBeVisible({ timeout: 15000 });

    await expect(card.getByTestId('product-feed-changes')).toContainText('2 updated, 1 removed');
    await expect(card.getByRole('combobox', { name: 'Check for changes' })).toHaveValue('15');

    await card.getByRole('combobox', { name: 'Refresh', exact: true }).selectOption('12');
    await expect.poll(() => calls.find((c) => c.method === 'PATCH')?.body).toEqual({ refreshHours: 12 });
    await card.getByRole('combobox', { name: 'Check for changes' }).selectOption('0');
    await expect.poll(() => calls.filter((c) => c.method === 'PATCH').at(-1)?.body).toEqual({ incrementalMinutes: 0 });
    await expect(card.getByTestId('product-feed-changes')).toHaveCount(0);

    await card.getByRole('button', { name: 'Disconnect' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('checkbox')).toBeChecked();
    await dialog.getByRole('button', { name: 'Disconnect' }).click();
    await expect(page.getByTestId('connect-store-form')).toBeVisible();
    await expect(page.getByText(/No products yet/)).toBeVisible();
    expect(calls.find((c) => c.method === 'DELETE')?.query).toEqual({ keepProducts: 'false' });
  });

  test('the source filter narrows the list to one store or import', async ({ page }) => {
    const { calls } = await fakeBackend(page, { apiImport: true });
    await openProducts(page);
    const list = page.getByTestId('agent-products');
    // One source only: nothing to choose between.
    await expect(list.locator('tbody tr', { hasText: 'Tefal' })).toBeVisible();
    await expect(page.getByTestId('products-source-filter')).toHaveCount(0);

    const form = page.getByTestId('connect-store-form');
    await form.getByPlaceholder('https://shop.example.com').fill('https://shop.example');
    await form.getByPlaceholder('ck_…').fill('ck_1234567890abcd');
    await form.getByPlaceholder('cs_…').fill(GOOD_SECRET);
    await form.getByRole('button', { name: 'Connect' }).click();
    await expect(page.getByTestId('product-feed').getByText('Up to date')).toBeVisible({ timeout: 15000 });

    const filter = page.getByTestId('products-source-filter');
    await expect(list.locator('tbody tr')).toHaveCount(3);
    await filter.selectOption({ label: 'API import "api"' });
    await expect(list.locator('tbody tr')).toHaveCount(1);
    await expect(list.locator('tbody tr')).toContainText('Tefal');
    expect(calls.some((c) => c.path.endsWith('/products') && c.query.source === 'api')).toBe(true);

    await filter.selectOption({ label: 'shop.example' });
    await expect(list.locator('tbody tr')).toHaveCount(2);
    await expect(list.locator('tbody tr', { hasText: 'Tefal' })).toHaveCount(0);

    await filter.selectOption({ label: 'All sources' });
    await expect(list.locator('tbody tr')).toHaveCount(3);
  });

  test('someone who does not own the agent sees no connect form', async ({ page }) => {
    await fakeBackend(page, { owner: 'someone-else' });
    await openProducts(page);
    await expect(page.getByText('No store is connected.')).toBeVisible();
    await expect(page.getByTestId('connect-store-form')).toHaveCount(0);
  });
});
