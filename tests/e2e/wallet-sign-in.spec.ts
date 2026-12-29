import { expect, test, type Page } from '@playwright/test';
import { ethers } from 'ethers';

// Wallet sign-in against a mocked API and a fake window.ethereum backed by a
// throwaway key. Nothing leaves the machine: other hosts are aborted and
// foreign websockets are swallowed.

test.use({ serviceWorkers: 'block' });

const MESSAGE = 'localhost wants you to sign in with your Ethereum account:\n0xabc\n\nSign in to Test.\n\nNonce: 0123456789abcdef';
const USER = {
  _id: 'u1', firstName: 'User', lastName: '0x1234', appId: 'e2e-app', defaultWallet: { walletAddress: '' },
  xmppPassword: 'x', isAllowedNewAppCreate: false, isAgreeWithTerms: true,
};
const SESSION = { success: true, token: 't', refreshToken: 'r', user: USER, app: { _id: 'e2e-app' }, isAllowedNewAppCreate: false };

interface Options {
  signIn: { status?: number; body: unknown };
  app?: Record<string, unknown>;
}

async function setup(page: Page, { signIn, app }: Options) {
  const wallet = ethers.Wallet.createRandom();
  const calls: Array<{ path: string; body: Record<string, string> }> = [];
  const signed: string[] = [];

  await page.exposeFunction('walletSign', async (hex: string) => {
    signed.push(ethers.toUtf8String(hex));
    return wallet.signMessage(ethers.getBytes(hex));
  });
  await page.addInitScript((address) => {
    const w = window as unknown as { ethereum: unknown; walletSign: (hex: string) => Promise<string> };
    w.ethereum = {
      isMetaMask: true,
      on() {},
      removeListener() {},
      request: async ({ method, params }: { method: string; params: string[] }) => {
        if (method === 'eth_requestAccounts' || method === 'eth_accounts') return [address];
        if (method === 'eth_chainId') return '0x1';
        if (method === 'personal_sign') return w.walletSign(params[0]);
        throw new Error(`unsupported ${method}`);
      },
    };
  }, wallet.address);

  await page.routeWebSocket((url) => !['127.0.0.1', 'localhost'].includes(url.hostname), () => {});
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (!['127.0.0.1', 'localhost'].includes(url.hostname)) return route.abort();
    if (!/^\/v[12]\//.test(url.pathname)) return route.continue();
    const json = (body: unknown, status = 200) =>
      route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.pathname === '/v1/apps/get-config') {
      return json({ result: { _id: 'e2e-app', displayName: 'Test', primaryColor: '#0052CD', signonOptions: ['email', 'metamask'], ...app } });
    }
    if (route.request().method() === 'POST' && /\/users\/(wallet\/|login\/mfa)/.test(url.pathname)) {
      calls.push({ path: url.pathname, body: route.request().postDataJSON() });
    }
    if (url.pathname === '/v2/users/wallet/challenge') {
      // Slow enough for a second click to land while the first is in flight.
      await new Promise((r) => setTimeout(r, 300));
      return json({ message: MESSAGE, nonce: '0123456789abcdef' });
    }
    if (url.pathname === '/v2/users/wallet/sign-in') return json(signIn.body, signIn.status);
    if (url.pathname === '/v2/users/login/mfa') return json(SESSION);
    return json({ ok: true, items: [], results: [] });
  });

  return { wallet, calls, signed };
}

const button = (page: Page) => page.getByRole('button', { name: 'metamask' });

test('existing wallet: challenge, the exact message signed, sign-in, lands off /login', async ({ page }) => {
  const { wallet, calls, signed } = await setup(page, { signIn: { body: { ...SESSION, isNewUser: false } } });
  await page.goto('/login');
  await button(page).dblclick();
  await expect(page.getByText('Successfully logged in with Metamask!')).toBeVisible();
  await expect(page).not.toHaveURL(/\/login/);
  await expect(page.getByText('Successfully registered with Metamask!')).toHaveCount(0);

  expect(calls.map((c) => c.path)).toEqual(['/v2/users/wallet/challenge', '/v2/users/wallet/sign-in']);
  expect(calls[0].body).toEqual({ appId: 'e2e-app', walletAddress: wallet.address });
  expect(signed).toEqual([MESSAGE]);
  expect(calls[1].body).toMatchObject({ appId: 'e2e-app', walletAddress: wallet.address, message: MESSAGE });
  expect(ethers.verifyMessage(MESSAGE, calls[1].body.signature)).toBe(wallet.address);
});

test('new wallet: registered toast and onboarding flag', async ({ page }) => {
  await setup(page, { signIn: { body: { ...SESSION, isNewUser: true } } });
  await page.goto('/register');
  await button(page).click();
  await expect(page.getByText('Successfully registered with Metamask!')).toBeVisible();
  await expect(page).not.toHaveURL(/\/(register|login)/);
  expect(await page.evaluate(() => localStorage.getItem('newUser'))).toBe('true');
});

for (const path of ['/login', '/register']) {
  test(`MFA account on ${path} finishes with a code`, async ({ page }) => {
    const { calls } = await setup(page, { signIn: { body: { mfaRequired: true, mfaToken: 'pending', expiresIn: 300 } } });
    await page.goto(path);
    await button(page).click();
    await page.getByPlaceholder('6-digit code').fill('123456');
    await page.getByRole('button', { name: 'Verify' }).click();
    await expect(page).not.toHaveURL(/\/(register|login)/);
    expect(calls.at(-1)).toEqual({ path: '/v2/users/login/mfa', body: { appId: 'e2e-app', mfaToken: 'pending', code: '123456' } });
  });
}

test('closed registration says there is no account for this wallet', async ({ page }) => {
  await setup(page, {
    app: { userRegistrationDisabled: true },
    signIn: { status: 403, body: { code: 'REGISTRATION_DISABLED', error: 'Registration is closed for this app' } },
  });
  await page.goto('/login');
  await button(page).click();
  await expect(page.getByText('No account found for this wallet.')).toBeVisible();
  await expect(page).toHaveURL(/\/login/);
  await expect(button(page)).toBeEnabled();
});
