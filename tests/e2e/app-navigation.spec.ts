import { expect, Page, Route, test } from '@playwright/test';

// Finding your way around an App, against a faked API: the chat app switcher,
// the browser translate bar, the tab strip on a phone, Open app and the two
// ways to start (a standalone app, or chat inside an existing product).
const USER_ID = 'e2e-user';
const APP_ID = 'e2eapp000000000000000003';

const baseApp = {
  _id: APP_ID,
  displayName: 'E2E Nav App',
  domainName: 'e2e-nav',
  creatorId: USER_ID,
  primaryColor: '#0052CD',
  signonOptions: ['email'],
  availableMenuItems: { chats: true, profile: true, settings: true },
  aiBot: { status: 'off', userId: 'e2e-bot' },
  defaultRooms: [],
  allowUsersToCreateRooms: true,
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

async function fakeBackend(page: Page, app: Record<string, unknown> = { ...baseApp }, apps: unknown[] = [app]) {
  const puts: Array<Record<string, unknown>> = [];
  const ownerSessions: string[] = [];
  const json = (route: Route, body: unknown, status = 200) =>
    route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
  await page.route('**/config.js', (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: 'window.__ETHORA_CONFIG__ = { VITE_AI_FEATURE_ENABLED: "true", VITE_ROOT_DOMAIN: "root.example", VITE_HOSTED_APPS_ROOT_DOMAIN: "apps.example" };',
    }),
  );
  await page.route(
    (url) => /^\/v[12]\//.test(url.pathname),
    async (route) => {
      const req = route.request();
      const { pathname } = new URL(req.url());
      if (pathname === '/v1/apps/get-config') return json(route, appConfig);
      if (pathname === '/v1/users/me') return json(route, me);
      if (pathname === '/v1/apps') return json(route, { apps, total: apps.length });
      if (pathname.endsWith('/owner-session')) {
        ownerSessions.push(pathname);
        return json(route, { error: 'not in this test' }, 502);
      }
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
  return { puts, ownerSessions };
}

const PHONE = { width: 390, height: 844 };

for (const [name, size] of [['desktop', { width: 1280, height: 800 }], ['phone', PHONE]] as const) {
  test(`chats: the owner of one App can switch to it (${name})`, async ({ page }) => {
    await page.setViewportSize(size);
    const { ownerSessions } = await fakeBackend(page);
    await page.goto('/app/chat');
    const select = page.getByTestId('chat-app-switcher');
    await expect(select).toBeVisible();
    await expect(select.locator('option')).toHaveText(['Ethora Test App (base app)', 'E2E Nav App']);
    await select.selectOption(APP_ID);
    await expect.poll(() => ownerSessions.length).toBeGreaterThan(0);
    expect(ownerSessions[0]).toContain(APP_ID);
  });
}

test('chats: no switcher when the only App is the base app itself', async ({ page }) => {
  await fakeBackend(page, { ...baseApp }, [{ ...baseApp, _id: 'e2e-app', displayName: 'Ethora Test App' }]);
  await page.goto('/app/chat');
  await expect(page.getByText('Testing chats in')).toBeVisible();
  await expect(page.getByTestId('chat-app-switcher')).toHaveCount(0);
});

// What Google Translate does to a page it translates: a 40px fixed bar on top
// and the body pushed down by an inline `top`.
const addTranslateBar = (page: Page) =>
  page.evaluate(() => {
    const bar = document.createElement('div');
    bar.className = 'skiptranslate';
    bar.style.cssText = 'position:fixed;top:0;left:0;width:100%;height:40px;z-index:10000001;background:#eee';
    document.body.prepend(bar);
    document.documentElement.style.height = '100%';
    document.body.style.cssText += 'position:relative;min-height:100%;top:40px;';
  });

for (const [name, size] of [['desktop', { width: 1280, height: 800 }], ['phone', PHONE]] as const) {
  test(`the browser translate bar does not cover the header (${name})`, async ({ page }) => {
    await page.setViewportSize(size);
    await fakeBackend(page);
    await page.goto('/app/chat');
    const header = page.getByTestId('app-menu');
    await expect(header).toBeVisible();
    await addTranslateBar(page);
    // A chat scrolling to its last message also scrolls the document when it can.
    await page.evaluate(async () => {
      await new Promise((r) => setTimeout(r, 200));
      window.scrollTo(0, document.documentElement.scrollHeight);
    });
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    const box = (await header.boundingBox())!;
    expect(box.y).toBeGreaterThanOrEqual(40);
    expect(box.y + box.height).toBeLessThanOrEqual(size.height);
  });
}

test('Open app is on every page of the App and goes to its own address', async ({ page }) => {
  await page.setViewportSize(PHONE);
  await fakeBackend(page, { ...baseApp, onboardingGoal: 'messenger' });
  for (const path of ['', '/users', '/settings?tab=Chats']) {
    await page.goto(`/app/admin/apps/${APP_ID}${path}`);
    const open = page.getByTestId('open-app').first();
    await expect(open).toBeVisible();
    await expect(open).toHaveAttribute('href', 'https://e2e-nav.apps.example');
  }
});

for (const path of ['', '/settings']) {
  test(`the tab strip shows there is more to scroll to on a phone (app${path || ' home'})`, async ({ page }) => {
    await page.setViewportSize(PHONE);
    await fakeBackend(page, { ...baseApp, onboardingGoal: 'messenger' });
    await page.goto(`/app/admin/apps/${APP_ID}${path}`);
    const right = page.getByTestId('scroll-hint-right').last();
    await expect(right).toBeVisible();
    await right.click();
    await expect(page.getByTestId('scroll-hint-left').last()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
}

test('the tab strip shows no arrows when everything fits', async ({ page }) => {
  await fakeBackend(page, { ...baseApp, onboardingGoal: 'messenger' });
  await page.goto(`/app/admin/apps/${APP_ID}/settings`);
  await expect(page.getByTestId('settings-intro')).toBeVisible();
  await expect(page.getByTestId('scroll-hint-right')).toHaveCount(0);
});

test('integration can be skipped: the App becomes a standalone one, after the 18+ confirmation', async ({ page }) => {
  const { puts } = await fakeBackend(page, { ...baseApp, onboardingGoal: 'sdk' });
  await page.goto(`/app/admin/apps/${APP_ID}`);
  const skip = page.getByTestId('skip-integration');
  await expect(skip).toContainText('https://e2e-nav.apps.example');
  const button = skip.getByRole('button', { name: 'Skip integration' });
  await expect(button).toBeDisabled();
  // The same safety preset as creating a messenger, Team by default.
  await expect(skip.getByTestId('messenger-preset').getByRole('radio', { name: /Team or business/ })).toBeChecked();
  await skip.getByRole('checkbox').check();
  await button.click();
  await expect(page.getByTestId('home-step-1')).toContainText('Name and logo');
  expect(puts).toEqual([
    { onboardingGoal: 'messenger' },
    { trustSafety: { imageLevel: 'standard', textToxicityAction: 'flag', textSevereAction: 'blur' } },
  ]);
  await expect(page.getByTestId('home-open-app')).toContainText('https://e2e-nav.apps.example');
});

test('skipping integration applies the chosen safety preset', async ({ page }) => {
  const { puts } = await fakeBackend(page, { ...baseApp, onboardingGoal: 'sdk' });
  await page.goto(`/app/admin/apps/${APP_ID}`);
  const skip = page.getByTestId('skip-integration');
  await skip.getByText('Clients, patients or a community').click();
  await skip.getByRole('checkbox').check();
  await skip.getByRole('button', { name: 'Skip integration' }).click();
  await expect(page.getByTestId('home-step-1')).toContainText('Name and logo');
  expect(puts[1]).toEqual({
    trustSafety: { imageLevel: 'strict', textToxicityAction: 'blur', textSevereAction: 'hide', piiAction: 'flag' },
  });
});

test('skipping integration keeps Trust & Safety the owner already set', async ({ page }) => {
  const { puts } = await fakeBackend(page, { ...baseApp, onboardingGoal: 'sdk', trustSafety: { imageLevel: 'strict' } });
  await page.goto(`/app/admin/apps/${APP_ID}`);
  const skip = page.getByTestId('skip-integration');
  await expect(skip).toBeVisible();
  await expect(skip.getByTestId('messenger-preset')).toHaveCount(0);
  await skip.getByRole('checkbox').check();
  await skip.getByRole('button', { name: 'Skip integration' }).click();
  await expect(page.getByTestId('home-step-1')).toContainText('Name and logo');
  expect(puts).toEqual([{ onboardingGoal: 'messenger' }]);
});

test('Open app says the app has its own sign-up', async ({ page }) => {
  await fakeBackend(page, { ...baseApp, onboardingGoal: 'messenger' });
  await page.goto(`/app/admin/apps/${APP_ID}`);
  const open = page.getByTestId('open-app').first();
  await expect(open).toBeVisible();
  await open.locator('xpath=..').getByRole('button', { name: 'What is this?' }).click();
  await expect(page.getByRole('tooltip')).toContainText('Your app has its own sign-up');
});

test('the start screen leads from integration to a standalone app', async ({ page }) => {
  await fakeBackend(page);
  await page.goto('/app/admin/start');
  await expect(page.getByTestId('start-progress')).toHaveText('Step 1 of 3: choose what to build');
  await page.getByTestId('onboarding-goal-sdk').click();
  await expect(page.getByTestId('start-progress')).toHaveText('Step 2 of 3: name it');
  await page.getByTestId('start-standalone').click();
  await expect(page.getByLabel('Messenger name')).toBeVisible();
});

test('who can create chats is found from Home and from Visibility & Privacy', async ({ page }) => {
  await fakeBackend(page, { ...baseApp, onboardingGoal: 'messenger' });
  await page.goto(`/app/admin/apps/${APP_ID}`);
  await expect(page.getByText('Now: users can create chats')).toBeVisible();
  await page.getByTestId('home-create-chats').click();
  await expect(page.getByTestId('create-chats-setting')).toBeVisible();
  await page.goto(`/app/admin/apps/${APP_ID}/settings?tab=Visibility+%26+Privacy`);
  await page.getByTestId('visibility-create-chats').click();
  await expect(page.getByTestId('create-chats-setting').getByRole('checkbox')).toBeChecked();
});

test('a new App gets the quick tour until it is closed; a help tip opens on hover', async ({ page }) => {
  await fakeBackend(page, { ...baseApp, onboardingGoal: 'sdk', createdAt: new Date().toISOString() });
  await page.goto(`/app/admin/apps/${APP_ID}`);
  await expect(page.getByTestId('quick-tour')).toBeVisible();
  await page.getByTestId('quick-tour').getByRole('button', { name: 'Got it' }).click();
  await page.reload();
  await expect(page.getByTestId('home-step-1')).toBeVisible();
  await expect(page.getByTestId('quick-tour')).toHaveCount(0);
  await page.locator('dt', { hasText: 'App ID' }).getByRole('button', { name: 'What is this?' }).hover();
  await expect(page.getByRole('tooltip')).toHaveText('Tells Ethora which app your code belongs to. It is safe to show.');
});

test('on a phone the open settings tab is in view and clear of the arrows', async ({ page }) => {
  await page.setViewportSize(PHONE);
  await fakeBackend(page, { ...baseApp, onboardingGoal: 'messenger' });
  await page.goto(`/app/admin/apps/${APP_ID}/settings?tab=Chats`);
  const tab = page.getByRole('tab', { name: 'Chats', exact: true });
  await expect(tab).toHaveAttribute('aria-selected', 'true');
  await expect(tab).toBeInViewport({ ratio: 1 });
  const arrow = await page.getByTestId('scroll-hint-right').last().boundingBox();
  const box = (await tab.boundingBox())!;
  if (arrow) expect(box.x + box.width).toBeLessThanOrEqual(arrow.x + 1);
});
