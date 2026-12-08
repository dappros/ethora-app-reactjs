import { expect, Page, Route, test } from '@playwright/test';

// Start screen and App Home (onboarding), against a faked API.
const USER_ID = 'e2e-user';
const APP_ID = 'e2eapp000000000000000002';

const baseApp = {
  _id: APP_ID,
  displayName: 'E2E Onboarding App',
  creatorId: USER_ID,
  primaryColor: '#0052CD',
  signonOptions: ['email'],
  availableMenuItems: { chats: true, profile: true, settings: true },
  aiBot: { status: 'on', userId: 'e2e-bot' },
  defaultChatRooms: [],
  stats: {},
};

const appConfig = {
  result: {
    _id: 'e2e-app',
    displayName: 'Ethora Test App',
    afterLoginPage: '/app/admin/apps',
    primaryColor: '#0052CD',
    signonOptions: ['email'],
    availableMenuItems: { chats: true, profile: true, settings: true },
    defaultRooms: [],
    isBaseApp: true,
    isAllowedNewAppCreate: true,
    usersCanFree: true,
    stats: {},
  },
};

const me = {
  token: 'e2e-token',
  refreshToken: 'e2e-refresh',
  user: {
    _id: USER_ID,
    appId: 'e2e-app',
    firstName: 'E2E',
    lastName: 'Owner',
    email: 'e2e@example.com',
    xmppUsername: `e2e-app_${USER_ID}`,
    xmppPassword: 'x',
    isAgreeWithTerms: true,
    isSuperAdmin: {},
  },
};

async function fakeBackend(page: Page, app: Record<string, unknown> = baseApp) {
  const puts: Array<Record<string, unknown>> = [];
  const json = (route: Route, body: unknown, status = 200) =>
    route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
  await page.route('**/config.js', (route) =>
    route.fulfill({ contentType: 'application/javascript', body: 'window.__ETHORA_CONFIG__ = { VITE_AI_FEATURE_ENABLED: "true" };' }),
  );
  await page.route(
    (url) => /^\/v[12]\//.test(url.pathname),
    async (route) => {
      const req = route.request();
      const { pathname } = new URL(req.url());
      if (pathname === '/v1/apps/get-config') return json(route, appConfig);
      if (pathname === '/v1/users/me') return json(route, me);
      if (pathname === '/v1/apps') return json(route, { apps: [app], total: 1 });
      if (pathname === `/v1/apps/${APP_ID}` && req.method() === 'PUT') {
        const body = req.postDataJSON() as Record<string, unknown>;
        puts.push(body);
        Object.assign(app, body);
        return json(route, { result: app });
      }
      if (pathname === `/v1/apps/${APP_ID}`) return json(route, { result: app });
      return json(route, { ok: true, items: [], total: 0 });
    },
  );
  await page.addInitScript(() => {
    localStorage.setItem('token-538', 'e2e-token');
    localStorage.setItem('refreshToken-538', 'e2e-refresh');
  });
  return { puts };
}

test('the start screen offers the four goals and the two quiet links', async ({ page }) => {
  await fakeBackend(page);
  await page.goto('/app/admin/start');
  for (const goal of ['website', 'sdk', 'messenger', 'selfHost']) {
    await expect(page.getByTestId(`onboarding-goal-${goal}`)).toBeVisible();
  }
  await expect(page.getByRole('link', { name: 'Connect the Ethora MCP server' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Just looking around' })).toBeVisible();
  await expect(page.getByTestId('onboarding-goal-website').getByRole('img')).toHaveAttribute('aria-label', /website/i);
});

test('an explicit intent skips the chooser; the name follows the website', async ({ page }) => {
  await fakeBackend(page);
  await page.goto('/app/admin/start?intent=widget');
  const website = page.getByTestId('onboarding-website');
  await expect(website).toBeVisible();
  await website.fill('yourbusiness.com');
  await expect(page.getByTestId('onboarding-name')).toHaveValue('Yourbusiness assistant');
  await expect(page.getByTestId('onboarding-create-assistant')).toBeEnabled();
});

test('the messenger goal needs the 18+ confirmation', async ({ page }) => {
  await fakeBackend(page);
  await page.goto('/app/admin/start?intent=messenger');
  await page.getByLabel('Messenger name').fill('Team Chat');
  const create = page.getByRole('button', { name: 'Create messenger' });
  await expect(create).toBeDisabled();
  await page.getByTestId('onboarding-adults-only').check();
  await expect(create).toBeEnabled();
});

test('an App without a goal asks what it is for, then shows that goal', async ({ page }) => {
  const { puts } = await fakeBackend(page, { ...baseApp });
  await page.goto(`/app/admin/apps/${APP_ID}`);
  await expect(page.getByTestId('app-home-choose')).toBeVisible();
  await page.getByTestId('app-home-choose').getByRole('button', { name: /Add chat and calls to my product/ }).click();
  expect(puts).toEqual([{ onboardingGoal: 'sdk' }]);
  await expect(page.getByTestId('home-step-1')).toContainText('Keys and code');
  await expect(page.getByTestId('home-step-1')).toContainText(APP_ID);
});

test('App Home follows the server milestones', async ({ page }) => {
  await fakeBackend(page, {
    ...baseApp,
    onboardingGoal: 'website',
    aiBot: { ...baseApp.aiBot, siteUrlsV2: [{ url: 'https://example.com/' }] },
    milestones: {
      knowledge_added: { firstAt: '2026-11-16T10:00:00Z', lastAt: null, count: 1 },
      agent_tested: { firstAt: '2026-11-16T10:05:00Z', lastAt: null, count: 1 },
      widget_test_page: { firstAt: '2026-11-16T10:10:00Z', lastAt: null, count: 1, meta: { host: '127.0.0.1' } },
    },
  });
  await page.goto(`/app/admin/apps/${APP_ID}`);
  await expect(page.getByTestId('home-step-1')).toHaveAttribute('data-done', 'true');
  await expect(page.getByTestId('home-step-2')).toHaveAttribute('data-done', 'true');
  await expect(page.getByTestId('home-step-3')).toContainText('Seen on a test page (127.0.0.1)');
  await expect(page.getByTestId('home-step-4')).not.toHaveAttribute('data-done', 'true');
  await expect(page.getByTestId('app-status-pill')).toHaveText('On a test page');
  await expect(page.getByRole('navigation', { name: 'App sections' }).getByRole('link', { name: 'Try In-App' })).toBeVisible();
});

test('an App whose widget ran before milestones: Home is live with the real conversation count', async ({ page }) => {
  // What the API derives from existing visitor conversations (meta.derived):
  // no host known, how many were answered not known.
  await fakeBackend(page, {
    ...baseApp,
    onboardingGoal: 'website',
    aiBot: { ...baseApp.aiBot, status: 'on', siteUrlsV2: [{ url: 'https://example.com/' }] },
    milestones: {
      widget_visitor: { firstAt: '2026-03-01T09:00:00Z', lastAt: '2026-10-20T18:00:00Z', count: 15, meta: { derived: true } },
      widget_installed: { firstAt: '2026-03-01T09:00:00Z', lastAt: '2026-10-20T18:00:00Z', count: 1, meta: { host: '', derived: true } },
      widget_answered_visitor: { firstAt: '2026-03-01T09:00:00Z', lastAt: '2026-10-20T18:00:00Z', count: null, meta: { derived: true } },
    },
  });
  await page.goto(`/app/admin/apps/${APP_ID}`);
  await expect(page.getByTestId('home-step-3')).toHaveAttribute('data-done', 'true');
  await expect(page.getByTestId('home-step-3')).toContainText('Live on your site');
  await expect(page.getByTestId('home-step-4')).toHaveAttribute('data-done', 'true');
  await expect(page.getByTestId('app-status-pill')).toHaveText('Live on your site');
  await expect(page.getByText('visitors who opened the chat')).toBeVisible();
  await expect(page.getByText('15', { exact: true })).toBeVisible();
  await expect(page.getByText('conversations answered')).toHaveCount(0);
});

test('sign-up attribution keeps utm_source, utm_medium and utm_campaign', async ({ page }) => {
  await page.route('**/config.js', (route) =>
    route.fulfill({ contentType: 'application/javascript', body: 'window.__ETHORA_CONFIG__ = {};' }),
  );
  await page.route(
    (url) => /^\/v[12]\//.test(url.pathname),
    (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(new URL(route.request().url()).pathname === '/v1/apps/get-config' ? appConfig : {}) }),
  );
  await page.goto('/register?utm_source=newsletter&utm_medium=email&utm_campaign=nov&first_page=%2Fai-widget%2F');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('urlParams'))).not.toBeNull();
  const params = JSON.parse((await page.evaluate(() => localStorage.getItem('urlParams'))) || '{}');
  expect(params).toMatchObject({ utm_source: 'newsletter', utm_medium: 'email', utm_campaign: 'nov', first_page: '/ai-widget/' });
});

test('an App made before goals existed is a website App when its assistant has website knowledge', async ({ page }) => {
  await fakeBackend(page, { ...baseApp, aiBot: { ...baseApp.aiBot, status: 'on', siteUrlsV2: [{ url: 'https://example.com/' }] } });
  await page.goto(`/app/admin/apps/${APP_ID}`);
  await expect(page.getByTestId('app-home')).toBeVisible();
  await expect(page.getByTestId('app-home-choose')).toHaveCount(0);
  await expect(page.getByTestId('home-step-1')).toContainText('Website added');
});

test('Requests under Conversations lists only this App\'s flow submissions; Home counts them', async ({ page }) => {
  await fakeBackend(page, { ...baseApp, onboardingGoal: 'website' });
  const sub = (id: string, room: string, name: string) => ({
    id, flow: 'appointment', room, completedAt: '2026-11-16T10:00:00Z',
    answers: [{ id: 'name', question: 'Your name', type: 'text', value: name }, { id: 'date', question: 'Date', type: 'date', value: '2026-11-20' }],
    data: {}, delivery: { status: 'none', attempts: 0, deliveredAt: null, lastAttemptAt: null, lastStatus: null, lastError: '' },
  });
  // ag1 is the viewer's own; ag2 (like the platform's default assistant, no
  // flows) and ag3 are not, so their submissions are never requested and only
  // ag3 counts in the note.
  const foreignRequests: string[] = [];
  page.on('request', (r) => {
    if (/\/v2\/agents\/ag[23]\/flow-submissions/.test(r.url())) foreignRequests.push(r.url());
  });
  await page.route('**/v2/agents/ag1', (route) =>
    route.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, agent: { id: 'ag1', ownerId: USER_ID, flows: [{ key: 'appointment' }] } }) }),
  );
  await page.route('**/v2/bot-instances**', (route) =>
    route.fulfill({ contentType: 'application/json', body: JSON.stringify({ items: ['ag1', 'ag2', 'ag3'].map((agentId) => ({ id: `bi-${agentId}`, agentId, appId: APP_ID })), total: 3 }) }),
  );
  await page.route('**/v2/agents/ag1/flow-submissions**', (route) =>
    route.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, total: 2, items: [sub('s1', `${APP_ID}_room1`, 'Alice'), sub('s2', 'otherapp_room9', 'Bob')] }) }),
  );
  for (const id of ['ag2', 'ag3']) {
    await page.route(`**/v2/agents/${id}`, (route) =>
      route.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, agent: { id, ownerId: 'system', flows: id === 'ag3' ? [{ key: 'contact' }] : [] } }) }),
    );
  }
  await page.goto(`/app/admin/apps/${APP_ID}`);
  await expect(page.getByTestId('home-requests')).toContainText('1');
  await page.getByTestId('home-requests').click();
  const list = page.getByTestId('app-requests');
  await expect(list).toContainText('Alice');
  await expect(list).not.toContainText('Bob');
  await list.getByRole('button', { name: /appointment/ }).click();
  await expect(list).toContainText('Your name');
  await expect(page.getByText('1 assistant(s) you cannot read were left out.')).toBeVisible();
  expect(foreignRequests).toEqual([]);
});

test('website path: the assistant is created; a website that cannot be read lands on Home with the reason', async ({ page }) => {
  const app = { ...baseApp, onboardingGoal: 'website', aiBot: { ...baseApp.aiBot, chatId: '' } };
  await fakeBackend(page, app);
  const json = (body: unknown, status = 200) => ({ status, contentType: 'application/json', body: JSON.stringify(body) });
  await page.route('**/v1/apps', (route) =>
    route.request().method() === 'POST' ? route.fulfill(json({ app })) : route.fallback(),
  );
  await page.route('**/v2/agents', (route) =>
    route.request().method() === 'POST' ? route.fulfill(json({ agent: { id: 'ag1', displayName: 'Yourbusiness assistant', ownerId: USER_ID } })) : route.fallback(),
  );
  await page.route(`**/v2/apps/${APP_ID}/agents/ag1/widget-instance`, (route) => route.fulfill(json({ ok: true, botInstance: { id: 'bi1' } })));
  await page.route(`**/v1/apps/${APP_ID}`, (route) =>
    route.request().method() === 'PUT'
      ? route.fulfill(json({ result: { ...app, defaultBotInstanceId: 'bi1', aiBot: { ...app.aiBot, status: 'on' } } }))
      : route.fallback(),
  );
  await page.route(`**/v2/apps/${APP_ID}/sources/site-crawl`, (route) =>
    route.fulfill(json({ success: false, error: 'getaddrinfo ENOTFOUND yourbusiness.example', code: 'CRAWL_FAILED' }, 422)),
  );
  await page.goto('/app/admin/start?intent=widget');
  await page.getByTestId('onboarding-website').fill('yourbusiness.example');
  await page.getByTestId('onboarding-create-assistant').click();
  await expect(page).toHaveURL(new RegExp(`/app/admin/apps/${APP_ID}$`));
  await expect(page.getByTestId('home-step-1')).toContainText('Your website could not be read yet');
  await expect(page.getByTestId('home-step-1')).toContainText('ENOTFOUND');
  await expect(page.getByTestId('crawl-failed-actions').getByRole('button', { name: 'Retry' })).toBeVisible();
});

test('SDK home shows the App ID and a paste-ready snippet; messenger home shows its steps', async ({ page }) => {
  await fakeBackend(page, { ...baseApp, onboardingGoal: 'sdk', appSecret: 'secret-value' });
  await page.goto(`/app/admin/apps/${APP_ID}`);
  await expect(page.getByTestId('home-step-1')).toContainText('Keys and code');
  await expect(page.getByTestId('home-step-1').locator('pre')).toContainText(`appId: '${APP_ID}'`);
  await expect(page.getByTestId('home-step-1')).not.toContainText('secret-value');

  await page.unrouteAll({ behavior: 'ignoreErrors' });
  await fakeBackend(page, { ...baseApp, onboardingGoal: 'messenger' });
  await page.goto(`/app/admin/apps/${APP_ID}`);
  await expect(page.getByTestId('home-step-1')).toContainText('Name and logo');
  await expect(page.getByTestId('home-step-2')).toContainText('Invite people');
  await expect(page.getByText('Trust & Safety settings')).toBeVisible();
});

test('Try In-App opens the App\'s chats under its header', async ({ page }) => {
  await fakeBackend(page, { ...baseApp, onboardingGoal: 'messenger' });
  await page.goto(`/app/admin/apps/${APP_ID}`);
  await page.getByRole('navigation', { name: 'App sections' }).getByRole('link', { name: 'Try In-App' }).click();
  await expect(page).toHaveURL(new RegExp(`/app/admin/apps/${APP_ID}/chats$`));
  await expect(page.getByRole('navigation', { name: 'App sections' }).getByRole('link', { name: 'Try In-App' })).toHaveAttribute('aria-current', 'page');
  await expect(page).toHaveTitle(/Try In-App - E2E Onboarding App/);
});

test('Conversations shows the visitor columns and message counts; a simple list is one click away', async ({ page }) => {
  await fakeBackend(page, { ...baseApp, onboardingGoal: 'website' });
  await page.route(`**/v2/apps/${APP_ID}/widget/conversations**`, (route) =>
    route.fulfill({ contentType: 'application/json', body: JSON.stringify({
      results: [{ _id: 'c1', name: `${APP_ID}_room1`, updatedAt: '2026-11-16T10:00:00Z', createdAt: '2026-11-16T09:00:00Z', messageCount: 12,
        visitor: { xmppUsername: `${APP_ID}_widget-v1`, metadata: { pageUrl: 'https://shop.example/pricing', country: 'GB', browser: 'Chrome', os: 'macOS' } } },
      { _id: 'c2', name: `${APP_ID}_room2`, updatedAt: '2026-11-16T11:00:00Z', createdAt: '2026-11-16T11:00:00Z', messageCount: 1,
        visitor: { xmppUsername: `${APP_ID}_widget-v2`, metadata: {} } }],
      pagination: { total: 2 } }) }),
  );
  await page.goto(`/app/admin/apps/${APP_ID}/conversations`);
  const table = page.locator('table');
  await expect(table).toBeVisible();
  for (const col of ['Visitor', 'Device', 'Website page', 'First seen', 'Last active']) {
    await expect(table.getByRole('columnheader', { name: col })).toBeVisible();
  }
  await expect(table.getByRole('link', { name: 'shop.example/pricing' })).toBeVisible();
  await expect(table).toContainText('United Kingdom');
  await expect(table.getByRole('button', { name: 'View (12 messages)' })).toBeVisible();
  await expect(table.getByRole('button', { name: 'View (1 message)' })).toBeVisible();
  await expect(table.getByRole('button', { name: 'Delete' })).toHaveCount(2);
  // A row's Delete asks first, through the same confirmation as the bulk one.
  await table.getByRole('button', { name: 'Delete' }).first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
  await page.getByRole('button', { name: 'Simple list' }).click();
  await expect(page.locator('table')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'View (12 messages)' })).toBeVisible();
});

test('app chats: Join automatically is on for existing chats and saves when changed', async ({ page }) => {
  const room = { jid: `${APP_ID}_c1`, chatId: 'c1', title: 'Lobby', pinned: true, creator: 'application' };
  await fakeBackend(page, { ...baseApp, defaultRooms: [room] });
  const patches: unknown[] = [];
  await page.route(`**/v1/apps/get-default-rooms/app-id/${APP_ID}`, (route) =>
    route.fulfill({ contentType: 'application/json', body: JSON.stringify([room]) }),
  );
  await page.route(`**/v1/apps/${APP_ID}/chats/*/defaults`, (route) => {
    patches.push(route.request().postDataJSON());
    route.fulfill({ contentType: 'application/json', body: JSON.stringify({ result: { ...room, autoJoin: false } }) });
  });
  await page.goto(`/app/admin/apps/${APP_ID}/settings?tab=Chats`);
  const box = page.getByTestId('chat-autojoin').first();
  await expect(box).toBeChecked();
  await box.uncheck();
  await expect.poll(() => patches).toEqual([{ autoJoin: false }]);
  await expect(box).not.toBeChecked();
});

test('creating an app chat closes the dialog and offers to activate an assistant', async ({ page }) => {
  const room = { jid: `${APP_ID}_c2`, chatId: 'c2', title: 'Front desk', pinned: true, creator: 'application' };
  await fakeBackend(page, { ...baseApp, defaultRooms: [] });
  let created = false;
  await page.route(`**/v1/apps/create-app-chat/${APP_ID}`, (route) => {
    created = true;
    route.fulfill({ contentType: 'application/json', body: JSON.stringify({ result: room }) });
  });
  await page.route(`**/v1/apps/get-default-rooms/app-id/${APP_ID}`, (route) =>
    route.fulfill({ contentType: 'application/json', body: JSON.stringify(created ? [room] : []) }),
  );
  await page.goto(`/app/admin/apps/${APP_ID}/settings?tab=Chats`);
  await page.getByRole('button', { name: /Add New Chat/ }).first().click();
  await page.getByPlaceholder('Chat Title').fill('Front desk');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByText('Activate an assistant?')).toBeVisible();
  await expect(page.getByPlaceholder('Chat Title')).toHaveCount(0);
});
