import { expect, Page, Route, test } from '@playwright/test';

// The language switch at the top of the app, against a faked API: the
// server's languages are offered, a pick applies at once, survives a reload and
// is saved to the profile of a signed-in user.
const USER_ID = 'e2e-user';

async function fakeBackend(page: Page, { signedIn = false, translateLanguages = [] as string[], accepts = translateLanguages, appLanguage = '' } = {}) {
  const user = {
    _id: USER_ID,
    appId: 'e2e-app',
    firstName: 'E2E',
    lastName: 'Owner',
    email: 'e2e@example.com',
    xmppUsername: `e2e-app_${USER_ID}`,
    xmppPassword: 'x',
    isAgreeWithTerms: true,
    isSuperAdmin: {},
    appLanguage,
  };
  const saved: unknown[] = [];
  const json = (route: Route, body: unknown) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  await page.route(
    (url) => /^\/v[12]\//.test(url.pathname),
    async (route) => {
      const req = route.request();
      const { pathname } = new URL(req.url());
      if (pathname === '/v1/apps/get-config') {
        return json(route, {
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
            translateLanguages,
          },
        });
      }
      if (pathname === '/v1/users/me') return json(route, { token: 't', refreshToken: 'r', user });
      if (req.method() === 'PUT' && pathname.startsWith('/v1/users')) {
        const body = req.postDataJSON();
        // The API refuses a language that it does not accept.
        if (accepts.length && body?.appLanguage && !accepts.includes(body.appLanguage)) {
          return route.fulfill({ status: 422, contentType: 'application/json', body: '{"error":"VALIDATION_ERROR"}' });
        }
        saved.push(body);
        if (body?.appLanguage) user.appLanguage = body.appLanguage;
        return json(route, { user });
      }
      return json(route, { apps: [], items: [], results: [], total: 0 });
    }
  );
  if (signedIn) {
    await page.addInitScript(() => {
      localStorage.setItem('token-538', 'e2e-token');
      localStorage.setItem('refreshToken-538', 'e2e-refresh');
    });
  }
  return saved;
}

const switcher = (page: Page) => page.getByTestId('language-switcher').filter({ visible: true });

test('signed out: every language is offered, Turkish applies at once and survives a reload', async ({ page }) => {
  await fakeBackend(page);
  await page.goto('/login');
  await switcher(page).click();
  await expect(page.getByRole('option')).toHaveText([
    'English', '中文', 'Español', 'العربية', 'Português', 'Українська', '日本語',
    'Türkçe', 'Tiếng Việt', '한국어', 'Bahasa Indonesia', 'Français', 'Italiano',
  ]);
  await page.getByRole('option', { name: 'Türkçe' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'tr-TR');
  await expect(page.getByText('Giriş yap').first()).toBeVisible();
  await page.reload();
  await expect(switcher(page)).toHaveText('TR');
  await expect(page.getByText('Giriş yap').first()).toBeVisible();
});

for (const [name, viewport] of [
  ['desktop', { width: 1280, height: 720 }],
  ['phone', { width: 390, height: 844 }],
] as const) {
  test(`signed in (${name}): the pick is saved to the profile`, async ({ page }) => {
    await page.setViewportSize(viewport);
    const saved = await fakeBackend(page, { signedIn: true });
    await page.goto('/app/admin/apps');
    await switcher(page).click();
    await page.getByRole('option', { name: 'Türkçe' }).click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'tr-TR');
    await expect.poll(() => saved).toContainEqual({ appLanguage: 'tr-TR' });
    await page.reload();
    await expect(switcher(page)).toHaveText('TR');
  });
}

test('desktop: language and theme stand next to the page title', async ({ page }) => {
  await fakeBackend(page, { signedIn: true });
  for (const path of ['admin/apps', 'chat', 'admin/agents', 'profile', 'account', 'help', 'admin/start', 'admin/self-hosted']) {
    await page.goto(`/app/${path}`);
    await expect(switcher(page), path).toHaveCount(1);
    await expect(page.getByRole('button', { name: /^Theme: / }).filter({ visible: true }), path).toHaveCount(1);
  }
  await page.goto('/app/admin/apps');
  // The page's own title, not the menu item: wait for the page first.
  await expect(switcher(page)).toBeVisible();
  const title = (await page.getByText('Apps', { exact: true }).filter({ visible: true }).last().boundingBox())!;
  const lang = (await switcher(page).boundingBox())!;
  const theme = (await page.getByRole('button', { name: /^Theme: / }).filter({ visible: true }).boundingBox())!;
  expect(lang.x).toBeGreaterThan(title.x + title.width - 1);
  expect(lang.x - title.x - title.width).toBeLessThan(40);
  expect(theme.x).toBeGreaterThan(lang.x);
  expect(Math.abs(lang.y + lang.height / 2 - title.y - title.height / 2)).toBeLessThan(8);
});

test('Chats: the chat follows the language and keeps the settings of its page', async ({ page }) => {
  const saved = await fakeBackend(page, { signedIn: true });
  await page.goto('/app/chat');
  await expect(page.getByRole('tab', { name: 'Files' })).toBeVisible();
  // The page hides the chat's own menu, which brings up the "Discover chats" button.
  const discover = (name: string) => page.getByRole('button', { name, exact: true });
  await expect(discover('Discover chats')).toBeVisible();
  await switcher(page).click();
  await page.getByRole('option', { name: 'Türkçe' }).click();
  await expect.poll(() => saved).toContainEqual({ appLanguage: 'tr-TR' });
  await expect(page.getByRole('tab', { name: 'Dosyalar' })).toBeVisible();
  await page.waitForTimeout(500);
  await expect(discover('Sohbetleri keşfedin')).toBeVisible();
  await page.getByRole('button', { name: /^Tema: / }).filter({ visible: true }).click();
  await page.getByRole('option').nth(1).click();
  await page.waitForTimeout(500);
  await expect(discover('Sohbetleri keşfedin')).toBeVisible();
});

test("the interface offers the languages of the server's list", async ({ page }) => {
  await fakeBackend(page, { translateLanguages: ['en-CA', 'fr-CA', 'es-US'] });
  await page.goto('/login');
  await switcher(page).click();
  await expect(page.getByRole('option')).toHaveText([/English/, /Español/, /Français/]);
});

test('a server without a list leaves every bundled language', async ({ page }) => {
  await fakeBackend(page);
  await page.goto('/login');
  await switcher(page).click();
  await expect(page.getByRole('option')).toHaveCount(13);
});

test('a language the server refuses is kept in this browser', async ({ page }) => {
  const saved = await fakeBackend(page, {
    signedIn: true,
    accepts: ['en-CA', 'fr-CA', 'es-US'],
    appLanguage: 'fr-CA',
  });
  await page.goto('/app/admin/apps');
  await expect(switcher(page)).toHaveText('FR');
  const refused = page.waitForResponse((r) => r.status() === 422);
  await switcher(page).click();
  await page.getByRole('option', { name: 'Türkçe' }).click();
  await refused;
  await expect(switcher(page)).toHaveText('TR');
  await page.waitForTimeout(500);
  await expect(page.locator('.Toastify__toast')).toHaveCount(0);
  // After a reload it still wins over the older choice in the profile.
  await page.reload();
  await page.waitForResponse((r) => r.url().endsWith('/users/me'));
  await page.waitForTimeout(500);
  await expect(switcher(page)).toHaveText('TR');
  // A language the server takes is saved as usual.
  await switcher(page).click();
  await page.getByRole('option', { name: 'Español' }).click();
  await expect.poll(() => saved).toContainEqual({ appLanguage: 'es-US' });
  await page.reload();
  await expect(switcher(page)).toHaveText('ES');
});

test.describe('a Turkish browser', () => {
  test.use({ locale: 'tr-TR' });
  test('starts in Turkish', async ({ page }) => {
    await fakeBackend(page);
    await page.goto('/login');
    await expect(switcher(page)).toHaveText('TR');
  });
});

test('Arabic mirrors the interface, and leaving it mirrors back', async ({ page }) => {
  await fakeBackend(page, { signedIn: true });
  await page.goto('/app/admin/apps');
  const menu = page.getByTestId('app-menu');
  await expect(menu).toBeVisible();
  const width = page.viewportSize()!.width;
  expect((await menu.boundingBox())!.x).toBeLessThan(width / 2);
  await switcher(page).click();
  await page.getByRole('option', { name: 'العربية' }).click();
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect.poll(async () => (await menu.boundingBox())!.x).toBeGreaterThan(width / 2);
  await switcher(page).click();
  await page.getByRole('option', { name: 'English' }).click();
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
});

test('a language that cannot be downloaded leaves the interface as it was', async ({ page }) => {
  await fakeBackend(page);
  await page.route(/locales\/uk/, (route) => route.abort());
  await page.goto('/login');
  await switcher(page).click();
  await page.getByRole('option', { name: 'Українська' }).click();
  await expect(page.getByText('Could not load this language')).toBeVisible();
  await expect(switcher(page)).toHaveText('EN');
});
