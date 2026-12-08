import { expect, Page, Route, test } from '@playwright/test';

// Agent Settings (/app/admin/agents/:id/settings) against an in-memory fake of
// the agents API. The tabs unmount on switch, so every panel re-reads the
// agent when it comes back into view; these specs guard against a panel
// showing the pre-save value after a save + tab switch, and against the
// Web / Docs Index tabs losing their App scope when the page is opened by URL.

const USER_ID = 'e2e-user';
const AGENT_ID = 'e2eagent0000000000000001';
const OWNED_APP = { _id: 'e2eapp000000000000000001', displayName: 'E2E Owned App' };

type Agent = Record<string, unknown> & { id: string };

// What GET /v2/agents/:id/heartbeat answers for the fake agent.
function heartbeatStatus(agent: Agent) {
  const hb = (agent.heartbeat || {}) as { enabled?: boolean; schedule?: string };
  const base = { enabled: !!hb.enabled, schedule: hb.schedule || '', description: null, abandonAfterHours: 72, roomsTotal: 0, lastRunAt: null, rooms: [] as unknown[] };
  if (!hb.enabled) return { ...base, state: 'off' };
  if (!hb.schedule) return { ...base, state: 'no-schedule' };
  return {
    ...base,
    state: 'running',
    description: 'every 30 minutes',
    roomsTotal: 2,
    lastRunAt: '2026-11-09T10:00:00.000Z',
    rooms: [
      { room: 'app_lesson@conference.x', title: 'Lesson room', lastRunAt: '2026-11-09T10:00:00.000Z', lastHumanAt: null, skipped: null },
      { room: 'app_old@conference.x', title: 'Old room', lastRunAt: null, lastHumanAt: null, skipped: 'idle' },
    ],
  };
}

function freshAgent(): Agent {
  return {
    id: AGENT_ID,
    address: '0x0000000000000000000000000000000000000001',
    ownerId: USER_ID,
    ownerAppId: OWNED_APP._id,
    originAppId: OWNED_APP._id,
    originAppName: OWNED_APP.displayName,
    botInstancesCount: 0,
    displayName: 'E2E Agent',
    avatarUrl: '',
    bio: '',
    prompt: 'You are a helpful assistant.',
    llmModel: '',
    responseMode: 'always',
    responseProbability: 1,
    cooldownSec: 0,
    soulMd: '',
    heartbeat: { enabled: false, schedule: '', prompt: '' },
    flowsYaml: '',
    flows: [],
    visibility: 'private',
    totalSiteSourceSize: 0,
  };
}

// Mirrors the backend: GET returns the enriched agent, writes return the bare
// projection (originAppName / botInstancesCount null).
function bare(agent: Agent): Agent {
  return { ...agent, originAppName: null, botInstancesCount: null };
}

async function fakeBackend(page: Page, opts: { botInstances?: unknown[]; watches?: Array<Record<string, unknown>>; agent?: Record<string, unknown> } = {}) {
  const agent: Agent = { ...freshAgent(), ...opts.agent };
  const watches = (opts.watches || []).map((w) => ({ ...w }));
  const watchesPath = `/v2/apps/${OWNED_APP._id}/sources/site-watches`;
  let refreshKey: Record<string, unknown> = { exists: false };
  const writes: Array<{ method: string; path: string; body: unknown }> = [];
  const generateCalls: Array<{ description: string; currentYaml?: string }> = [];

  const json = (route: Route, body: unknown, status = 200) =>
    route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

  await page.route(
    (url) => /^\/v[12]\//.test(url.pathname),
    async (route) => {
      const req = route.request();
      const { pathname } = new URL(req.url());
      const method = req.method();
      const body = req.postDataJSON?.() ?? null;
      if (method !== 'GET') writes.push({ method, path: pathname, body });

      if (pathname === '/v1/apps/get-config') return json(route, appConfig);
      if (pathname === '/v1/users/me') return json(route, me);
      if (pathname === '/v1/apps') return json(route, { apps: [OWNED_APP], total: 1 });
      if (pathname === '/v2/agents' && method === 'GET') return json(route, { ok: true, total: 1, items: [agent] });
      if (pathname === '/v2/agents/flows/validate') {
        // Scripts containing "oops" fail on their third line, like the API's compiler would.
        const text = String((body as { flowsYaml?: string })?.flowsYaml || '');
        if (text.includes('oops')) {
          return json(route, { ok: false, errors: [{ path: 'flows.start.steps[0]', message: 'unknown step kind "oops"', line: 3 }] });
        }
        if (text.includes('booking:')) return json(route, { ok: true, flowKeys: ['start', 'booking'], map: BOOKING_MAP });
        return json(route, { ok: true, flowKeys: ['main'] });
      }
      if (pathname === '/v2/agents/flows/simulate') return json(route, fakeSimulate(body as { state?: { flowKey: string } | null; input?: string }));
      if (pathname === '/v2/agents/flows/generate') {
        const { description, currentYaml } = body as { description: string; currentYaml?: string };
        generateCalls.push({ description, currentYaml });
        if (/invalid/i.test(description)) {
          return json(route, { error: 'The generated flows did not pass validation', code: 'FLOWS_GENERATION_INVALID', details: [{ path: 'flows.start.steps[0]', message: 'unknown flow "bookingg"', line: 5 }] }, 422);
        }
        return json(route, { ok: true, flowsYaml: BOOKING_YAML, flowKeys: ['start', 'booking'], warnings: ['Flow "booking" has no button.'], map: BOOKING_MAP });
      }
      if (pathname === `/v2/agents/${AGENT_ID}/bot-instances`) return json(route, { ok: true, items: opts.botInstances || [] });
      if (pathname === `/v2/agents/${AGENT_ID}` && method === 'GET') return json(route, { ok: true, agent });
      if (pathname === `/v2/agents/${AGENT_ID}/heartbeat`) return json(route, { ok: true, result: heartbeatStatus(agent) });
      if (pathname === `/v2/agents/${AGENT_ID}` && method === 'PUT') {
        // Like the API: a switched-on heartbeat needs a schedule it understands.
        const hb = (body as { heartbeat?: { enabled?: boolean; schedule?: string } })?.heartbeat;
        if (hb?.enabled && !/^(every |idle )?\d+\s*[mhd]$|^daily|^[\d*]/.test(String(hb.schedule || ''))) {
          return json(route, { error: 'Heartbeat schedule "twice a day" is not understood. Use an interval, an idle time, a daily time or a 5-field cron, for example: every 2h, idle 30m, daily 09:00, 0 9 * * mon-fri', code: 'HEARTBEAT_SCHEDULE_INVALID' }, 422);
        }
        Object.assign(agent, body);
        return json(route, { ok: true, agent: bare(agent) });
      }
      if (pathname === `/v2/agents/${AGENT_ID}/soul` && method === 'POST') {
        agent.soulMd = (body as { soulMd: string }).soulMd;
        return json(route, { ok: true, agent: bare(agent) });
      }
      if (pathname === `/v2/agents/${AGENT_ID}/visibility` && method === 'POST') {
        agent.visibility = (body as { visibility: string }).visibility;
        return json(route, { ok: true, agent: bare(agent) });
      }
      if (pathname === `/v2/agents/${AGENT_ID}/try` && method === 'POST') {
        const { text, history } = body as { text: string; history: unknown[] };
        return json(route, {
          ok: true,
          reply: `Answer ${history.length / 2 + 1} to: ${text}`,
          sources: ['https://example.com/pricing'],
          ragDocsUsed: 2,
          model: 'test',
        });
      }
      if (pathname === `/v2/agents/${AGENT_ID}/knowledge` && method === 'GET') {
        return json(route, {
          ok: true,
          pages: 3,
          docs: 1,
          chunks: 40,
          missing: { pages: 2, docs: 0, examples: ['https://example.com/a', 'https://example.com/b'] },
          lastIndexedAt: '2026-10-05T10:00:00.000Z',
          indexAvailable: true,
        });
      }
      if (pathname === watchesPath && method === 'GET') return json(route, { result: watches });
      const keyPath = `/v2/apps/${OWNED_APP._id}/sources/refresh-key`;
      if (pathname === keyPath && method === 'GET') return json(route, { result: refreshKey });
      if (pathname === keyPath && method === 'POST') {
        refreshKey = { exists: true, keyPrefix: 'erk_abc123', createdAt: '2026-10-14T10:00:00.000Z', lastUsedAt: null };
        return json(route, { result: { ...refreshKey, key: 'erk_abc123e2efullkey' } });
      }
      if (pathname === keyPath && method === 'DELETE') {
        refreshKey = { exists: false };
        return json(route, { result: { revoked: true } });
      }
      const watchMatch = pathname.startsWith(`${watchesPath}/`) ? pathname.slice(watchesPath.length + 1).split('/') : null;
      if (watchMatch) {
        const watch = watches.find((w) => w.id === watchMatch[0]);
        if (!watch) return json(route, { error: 'Site not found', code: 'SITE_WATCH_NOT_FOUND' }, 404);
        if (method === 'PATCH') {
          Object.assign(watch, { schedule: (body as { schedule: string }).schedule, pausedReason: null });
          return json(route, { result: watch });
        }
        if (watchMatch[1] === 'refresh' && method === 'POST') {
          if (watch.lastJobId === 'running') return json(route, { error: 'busy', code: 'SITE_REFRESH_IN_PROGRESS' }, 409);
          watch.lastJobId = 'running';
          return json(route, { status: 'queued', jobId: 'a'.repeat(32), watchId: watch.id, url: watch.url });
        }
      }
      if (pathname === `/v2/agents/${AGENT_ID}/ai-usage`) {
        return json(route, { ok: true, result: { month: '2026-10', monthToDate: 48352, lastMonth: 120000, byKind: [{ kind: 'reply', totalTokens: 40000, calls: 30 }, { kind: 'embed_query', totalTokens: 8352, calls: 30 }] } });
      }
      if (pathname === `/v2/agents/${AGENT_ID}/knowledge/rebuild` && method === 'POST') {
        return json(route, { ok: true, pages: 2, docs: 0 }, 202);
      }
      // Everything else the shell asks for on load (license, stats, sources
      // lists, ...) gets an empty success so nothing reaches a real server.
      return json(route, { ok: true, items: [], total: 0 });
    },
  );

  // A stored token makes the app restore the session through /v1/users/me.
  await page.addInitScript(() => {
    localStorage.setItem('token-538', 'e2e-token');
    localStorage.setItem('refreshToken-538', 'e2e-refresh');
  });

  return { agent, writes, generateCalls };
}


// A two-flow script the fake flows API understands (map, simulate, generate).
const BOOKING_YAML = `version: 1
flows:
  start:
    steps:
      - say: "Hi! What do you need?"
        buttons:
          - { label: "Book", goto: booking }
  booking:
    trigger: { phrases: ["book"] }
    steps:
      - ask: "For how many people?"
        id: guests
      - end: true
`;

const BOOKING_MAP = {
  partial: false,
  entry: 'start',
  flows: [
    {
      key: 'start',
      description: '',
      isStart: true,
      phrases: [],
      reach: 'entry',
      line: 3,
      steps: [{ index: 0, kind: 'say', line: 5, text: 'Hi! What do you need?', buttons: [{ label: 'Book', goto: 'booking' }] }],
    },
    {
      key: 'booking',
      description: '',
      isStart: false,
      phrases: ['book'],
      reach: 'trigger',
      line: 8,
      steps: [
        { index: 0, kind: 'ask', line: 10, text: 'For how many people?', id: 'guests', type: 'text', required: true },
        { index: 1, kind: 'end', line: 12 },
      ],
    },
  ],
  edges: [{ from: { flow: 'start', step: 0, button: 0 }, to: 'booking', via: 'button', label: 'Book' }],
  warnings: [{ code: 'UNKNOWN_PLACEHOLDER', flow: 'booking', step: 0, message: 'Flow "booking", step 1: {nobody} is not the id of any asked question, so it shows as empty.' }],
};

// The fake simulator: opening shows the menu, "Book" asks, any answer ends, anything else is the agent's.
function fakeSimulate(body: { state?: { flowKey: string } | null; input?: string }) {
  const bot = (text: string, buttons: Array<{ label: string; value: string }> = []) => ({ kind: 'bot', text, buttons });
  if (!body.input && !body.state) {
    return { ok: true, messages: [bot('Hi! What do you need?', [{ label: 'Book', value: 'Book' }])], buttons: [{ label: 'Book', value: 'Book' }], state: { flowKey: 'start', stepIndex: 0, slots: {}, retries: 0, reask: false }, ended: false, outcome: 'opened' };
  }
  if (body.input === 'Book') {
    return { ok: true, messages: [bot('For how many people?')], buttons: [], state: { flowKey: 'booking', stepIndex: 0, slots: {}, retries: 0, reask: false }, ended: false, outcome: 'consumed' };
  }
  if (body.state && body.state.flowKey === 'booking') {
    return { ok: true, messages: [], buttons: [], state: null, ended: true, outcome: 'consumed' };
  }
  return { ok: true, messages: [{ kind: 'llm', reason: 'free' }], buttons: [], state: null, ended: true, outcome: 'none' };
}

const appConfig = {
  result: {
    _id: 'e2e-app',
    displayName: 'Ethora Test App',
    afterLoginPage: '/app/admin/apps',
    appTagline: 'Playwright agent settings',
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

async function openTab(page: Page, tab: string) {
  await page.goto(`/app/admin/agents/${AGENT_ID}/settings?tab=${encodeURIComponent(tab)}`);
}

async function switchAwayAndBack(page: Page, tab: string) {
  const other = tab === 'Persona' ? 'Instructions' : 'Persona';
  await page.getByRole('tab', { name: other, exact: true }).click();
  await page.getByRole('tab', { name: tab, exact: true }).click();
}

test.describe('Agent Settings keeps saved values across tab switches', () => {
  test('Persona', async ({ page }) => {
    await fakeBackend(page);
    await openTab(page, 'Persona');
    await page.getByLabel('Display name').fill('Renamed agent');
    await page.getByLabel('Bio').fill('A new bio');
    await page.getByRole('button', { name: 'Save persona' }).click();
    await expect(page.getByText('Saved', { exact: true })).toBeVisible();
    await switchAwayAndBack(page, 'Persona');
    await expect(page.getByLabel('Display name')).toHaveValue('Renamed agent');
    await expect(page.getByLabel('Bio')).toHaveValue('A new bio');
  });

  test('Instructions', async ({ page }) => {
    const { writes } = await fakeBackend(page);
    await openTab(page, 'Instructions');
    const prompt = page.locator('textarea').first();
    await expect(prompt).toHaveValue('You are a helpful assistant.');
    await prompt.fill('You answer questions about the e2e suite.');
    await page.getByRole('button', { name: 'Save instructions' }).click();
    await expect(page.getByText('Instructions saved')).toBeVisible();
    expect(writes).toContainEqual(
      expect.objectContaining({ method: 'PUT', body: { prompt: 'You answer questions about the e2e suite.' } }),
    );
    await switchAwayAndBack(page, 'Instructions');
    await expect(page.locator('textarea').first()).toHaveValue('You answer questions about the e2e suite.');
  });

  test('Memory', async ({ page }) => {
    await fakeBackend(page);
    await openTab(page, 'Memory');
    await page.locator('textarea').first().fill('# Soul\nCalm and brief.');
    await page.getByRole('button', { name: 'Save memory' }).click();
    await expect(page.getByText('Memory saved')).toBeVisible();
    await switchAwayAndBack(page, 'Memory');
    await expect(page.locator('textarea').first()).toHaveValue('# Soul\nCalm and brief.');
  });

  test('Heartbeat', async ({ page }) => {
    await fakeBackend(page);
    await openTab(page, 'Heartbeat');
    await page.getByLabel('Enabled').check();
    await page.getByLabel(/^Schedule/).fill('every 30m');
    await page.getByLabel('Heartbeat prompt').fill('Post a short status.');
    await page.getByRole('button', { name: 'Save heartbeat' }).click();
    await expect(page.getByText('Heartbeat saved')).toBeVisible();
    await switchAwayAndBack(page, 'Heartbeat');
    await expect(page.getByLabel('Enabled')).toBeChecked();
    await expect(page.getByLabel(/^Schedule/)).toHaveValue('every 30m');
    await expect(page.getByLabel('Heartbeat prompt')).toHaveValue('Post a short status.');
    const status = page.getByTestId('heartbeat-status');
    await expect(status).toContainText('Running every 30 minutes in 1 of 2 rooms.');
    await expect(status).toContainText('Lesson room');
    await expect(status).toContainText('Old room · skipped: nobody has written here for 72 hours');
  });

  test('Heartbeat: a switched-on heartbeat without a schedule says why it is not running, and an unreadable schedule is refused', async ({ page }) => {
    const { agent } = await fakeBackend(page);
    agent.heartbeat = { enabled: true, schedule: '', prompt: '' };
    await openTab(page, 'Heartbeat');
    await expect(page.getByTestId('heartbeat-status')).toContainText('Not running: add a schedule.');
    await expect(page.getByLabel(/^Schedule/)).toHaveAttribute('placeholder', /0 9 \* \* mon-fri/);
    await page.getByLabel(/^Schedule/).fill('twice a day');
    await page.getByRole('button', { name: 'Save heartbeat' }).click();
    await expect(page.getByText(/is not understood/)).toBeVisible();
  });

  test('Flows', async ({ page }) => {
    await fakeBackend(page);
    await openTab(page, 'Flows');
    const yaml = 'flows:\n  - key: main\n    steps: []\n';
    await page.locator('textarea').first().fill(yaml);
    const save = page.getByRole('button', { name: 'Save flows' });
    await save.click();
    await expect(page.getByText('Flows saved')).toBeVisible();
    // Saved means clean: the button only enables again on a new edit.
    await expect(save).toBeDisabled();
    await switchAwayAndBack(page, 'Flows');
    await expect(page.locator('textarea').first()).toHaveValue(yaml);
    await expect(save).toBeDisabled();
  });

  test('Flows are checked while typing', async ({ page }) => {
    const { writes } = await fakeBackend(page);
    await openTab(page, 'Flows');
    const editor = page.getByTestId('flows-editor');
    const save = page.getByRole('button', { name: 'Save flows' });

    await editor.fill('version: 1\nflows:\n  oops: true\n');
    await expect(page.getByTestId('flows-errors')).toContainText('unknown step kind "oops"');
    await expect(save).toBeDisabled();
    await expect(page.getByText('Fix the errors above to save')).toBeVisible();
    // The gutter numbers every line and marks the one the error points at.
    await expect(page.getByTestId('flows-line-3')).toHaveAttribute('data-error', 'true');
    await expect(page.getByTestId('flows-line-1')).not.toHaveAttribute('data-error', 'true');
    await expect(page.getByTestId('flows-line-4')).toHaveText('4');

    // The line link selects the offending line in the editor.
    await page.getByRole('button', { name: 'line 3:' }).click();
    const selected = await editor.evaluate((el: HTMLTextAreaElement) => el.value.slice(el.selectionStart, el.selectionEnd));
    expect(selected).toBe('  oops: true');

    // Going back to the stored script clears the old errors.
    await editor.fill('');
    await expect(page.getByTestId('flows-errors')).toHaveCount(0);

    await editor.fill('version: 1\nflows:\n  main:\n    steps: []\n');
    await expect(page.getByTestId('flows-status')).toHaveText('Flows found: main');
    await expect(page.getByTestId('flows-errors')).toHaveCount(0);
    await expect(page.locator('[data-testid^="flows-line-"][data-error]')).toHaveCount(0);
    await save.click();
    await expect(page.getByText('Flows saved')).toBeVisible();
    expect(writes.filter((w) => w.method === 'PUT')).toHaveLength(1);
  });

  test('Flows gutter follows the editor when it scrolls', async ({ page }) => {
    await fakeBackend(page);
    await openTab(page, 'Flows');
    const editor = page.getByTestId('flows-editor');
    await editor.fill(Array.from({ length: 80 }, (_, i) => `# line ${i + 1}`).join('\n'));
    await editor.evaluate((el: HTMLTextAreaElement) => {
      el.scrollTop = 30 * 20;
      el.dispatchEvent(new Event('scroll'));
    });
    // Line 31 sits at the top of the editor, and its number at the top of the gutter.
    const box = await editor.boundingBox();
    const num = await page.getByTestId('flows-line-31').boundingBox();
    expect(box && num && Math.abs(num.y - (box.y + 8))).toBeLessThan(3);
  });

  test('Visibility', async ({ page }) => {
    await fakeBackend(page);
    await openTab(page, 'Visibility');
    await page.locator('input[type="radio"][value="unlisted"]').click();
    await expect(page.locator('input[type="radio"][value="unlisted"]')).toBeChecked();
    await switchAwayAndBack(page, 'Visibility');
    await expect(page.locator('input[type="radio"][value="unlisted"]')).toBeChecked();
  });
});

test.describe('Agent Flows: generate, map and try', () => {
  test('Submissions is offered to the owner, directly or through an owned App, and to nobody else', async ({ page }) => {
    const tab = page.getByRole('tab', { name: 'Submissions' });
    await fakeBackend(page, { agent: { ownerId: 'someone-else' } });
    await openTab(page, 'Flows');
    await expect(tab).toBeVisible();

    await page.unrouteAll({ behavior: 'ignoreErrors' });
    await fakeBackend(page, { agent: { ownerId: 'system', ownerAppId: null, visibility: 'public' } });
    const requests: string[] = [];
    page.on('request', (r) => {
      if (r.url().includes('/flow-submissions')) requests.push(r.url());
    });
    await openTab(page, 'Flows');
    await expect(page.getByRole('tab', { name: 'Try flow' })).toBeVisible();
    await expect(tab).toHaveCount(0);
    expect(requests).toEqual([]);
  });

  test('Generate with AI previews the change and only fills the editor', async ({ page }) => {
    const { writes, generateCalls } = await fakeBackend(page);
    await openTab(page, 'Flows');
    const editor = page.getByTestId('flows-editor');
    await page.getByTestId('flows-generate-open').click();
    const dialog = page.getByTestId('flows-generate-dialog');
    const submit = page.getByTestId('flows-generate-submit');
    await expect(submit).toBeDisabled();
    await page.getByTestId('flows-generate-description').fill('Take table bookings');
    await submit.click();

    // The result is a preview: diff against the (empty) editor, warnings, nothing applied yet.
    await expect(page.getByTestId('flows-generate-summary')).toContainText('start, booking');
    await expect(page.getByTestId('flows-generate-warnings')).toContainText('has no button');
    await expect(dialog.locator('[data-diff="add"]').first()).toContainText('version: 1');
    await expect(editor).toHaveValue('');
    expect(generateCalls).toEqual([{ description: 'Take table bookings', currentYaml: undefined }]);
    await page.getByTestId('flows-generate-view-map').click();
    await expect(dialog.getByTestId('flows-card-booking')).toBeVisible();
    await page.getByTestId('flows-generate-view-yaml').click();
    await expect(page.getByTestId('flows-generate-yaml')).toContainText('goto: booking');

    await page.getByTestId('flows-generate-apply').click();
    await expect(dialog).toHaveCount(0);
    await expect(editor).toHaveValue(BOOKING_YAML);
    // Dirty, not saved: the operator still has to press Save.
    const save = page.getByRole('button', { name: 'Save flows' });
    await expect(save).toBeEnabled();
    expect(writes.filter((w) => w.method === 'PUT')).toHaveLength(0);
    await save.click();
    await expect(page.getByText('Flows saved')).toBeVisible();
    expect(writes.filter((w) => w.method === 'PUT')).toHaveLength(1);
  });

  test('Generate with AI extends the current script and can be discarded', async ({ page }) => {
    const { generateCalls } = await fakeBackend(page);
    await openTab(page, 'Flows');
    const editor = page.getByTestId('flows-editor');
    await editor.fill('flows:\n  main:\n    steps: []\n');
    await page.getByTestId('flows-generate-open').click();
    // With a script in the editor the default is to extend it.
    await expect(page.getByLabel('Extend the current script')).toBeChecked();
    await page.getByTestId('flows-generate-description').fill('Add bookings');
    await page.getByTestId('flows-generate-submit').click();
    await expect(page.getByTestId('flows-generate-diff').locator('[data-diff="del"]').first()).toContainText('main:');
    expect(generateCalls[0].currentYaml).toBe('flows:\n  main:\n    steps: []\n');
    await page.getByRole('button', { name: 'Discard' }).click();
    await expect(page.getByTestId('flows-generate-dialog')).toHaveCount(0);
    await expect(editor).toHaveValue('flows:\n  main:\n    steps: []\n');
  });

  test('Generate with AI shows why a script could not be produced', async ({ page }) => {
    await fakeBackend(page);
    await openTab(page, 'Flows');
    await page.getByTestId('flows-generate-open').click();
    await page.getByTestId('flows-generate-description').fill('something invalid');
    await page.getByTestId('flows-generate-submit').click();
    const err = page.getByTestId('flows-generate-error');
    await expect(err).toContainText('could not produce a valid script');
    await expect(err).toContainText('unknown flow "bookingg"');
    await expect(page.getByTestId('flows-editor')).toHaveValue('');
    // The request stays editable for another try.
    await expect(page.getByTestId('flows-generate-description')).toHaveValue('something invalid');
  });

  test('Map draws the flows of the editor text and jumps to the line', async ({ page }) => {
    await fakeBackend(page);
    await openTab(page, 'Flows');
    const editor = page.getByTestId('flows-editor');
    await expect(page.getByTestId('flows-tab-map')).toBeVisible();
    await page.getByTestId('flows-tab-map').click();
    await expect(page.getByTestId('flows-map-empty')).toBeVisible();

    await page.getByTestId('flows-tab-editor').click();
    await editor.fill(BOOKING_YAML);
    await page.getByTestId('flows-tab-map').click();
    await expect(page.getByTestId('flows-card-start')).toHaveAttribute('data-reach', 'entry');
    await expect(page.getByTestId('flows-card-booking')).toHaveAttribute('data-reach', 'trigger');
    await expect(page.getByTestId('flows-edge')).toHaveCount(1);
    await expect(page.getByTestId('flows-map-warnings')).toContainText('{nobody}');

    // A box jumps to its line in the editor.
    await page.getByTestId('flows-card-booking').getByRole('button', { name: /booking/ }).first().click();
    await expect(editor).toBeVisible();
    const selected = await editor.evaluate((el: HTMLTextAreaElement) => el.value.slice(el.selectionStart, el.selectionEnd));
    expect(selected).toBe('  booking:');
  });

  test('Try flow plays the script without saving anything', async ({ page }) => {
    const { writes } = await fakeBackend(page);
    await openTab(page, 'Flows');
    await page.getByTestId('flows-editor').fill(BOOKING_YAML);
    await page.getByTestId('flows-tab-try').click();

    const transcript = page.getByTestId('flows-try-transcript');
    await expect(transcript).toContainText('Hi! What do you need?');
    await transcript.getByRole('button', { name: 'Book' }).click();
    await expect(transcript).toContainText('For how many people?');
    await page.getByTestId('flows-try-input').fill('four');
    await page.getByTestId('flows-try-send').click();
    await expect(transcript).toContainText('The script ended');

    // Outside the script the live agent would answer: a placeholder bubble.
    await page.getByTestId('flows-try-input').fill('what are your hours?');
    await page.getByTestId('flows-try-send').click();
    await expect(page.getByTestId('flows-try-llm')).toContainText('The agent answers here');

    await page.getByTestId('flows-try-restart').click();
    await expect(page.getByTestId('flows-try-llm')).toHaveCount(0);
    await expect(transcript).toContainText('Hi! What do you need?');

    // Editing the script mid-conversation offers a restart instead of breaking the run.
    await page.getByTestId('flows-tab-editor').click();
    await page.getByTestId('flows-editor').fill(BOOKING_YAML + '# edited\n');
    await page.getByTestId('flows-tab-try').click();
    await expect(page.getByTestId('flows-try-stale')).toBeVisible();
    expect(writes.filter((w) => w.method === 'PUT')).toHaveLength(0);
  });

  test('Try flow with nothing written or with errors does not run', async ({ page }) => {
    await fakeBackend(page);
    await openTab(page, 'Flows');
    await page.getByTestId('flows-tab-try').click();
    await expect(page.getByTestId('flows-try-empty')).toBeVisible();
    await page.getByTestId('flows-tab-editor').click();
    await page.getByTestId('flows-editor').fill('version: 1\nflows:\n  oops: true\n');
    await expect(page.getByTestId('flows-errors')).toContainText('unknown step kind');
    await page.getByTestId('flows-tab-try').click();
    await expect(page.getByTestId('flows-try-blocked')).toBeVisible();
    await expect(page.getByTestId('flows-try-input')).toBeDisabled();
  });
});

test.describe('Agent Settings opened by URL', () => {
  for (const tab of ['Web Index', 'Docs Index']) {
    test(`${tab} resolves the agent's App without visiting the Apps page`, async ({ page }) => {
      await fakeBackend(page);
      await openTab(page, tab);
      await expect(page.getByRole('tab', { name: tab, exact: true })).toHaveAttribute('aria-selected', 'true');
      await expect(page.getByText(/No app picked/)).toHaveCount(0);
      if (tab === 'Web Index') {
        await expect(page.getByPlaceholder('https://example.com')).toBeEnabled();
      } else {
        await expect(page.locator('input[type="file"]')).toBeEnabled();
        // Styled picker with a drop area instead of the browser's file input.
        await expect(page.getByTestId('docs-drop-zone').getByRole('button', { name: 'Choose files' })).toBeEnabled();
        await expect(page.getByText('or drag files here')).toBeVisible();
      }
    });
  }
});

test.describe('Agent Settings: renamed tabs, Try it, knowledge health', () => {
  test('old ?tab= names still open the renamed tabs', async ({ page }) => {
    await fakeBackend(page);
    await openTab(page, 'Context');
    await expect(page.getByRole('tab', { name: 'Instructions', exact: true })).toHaveAttribute('aria-selected', 'true');
    await openTab(page, 'SOUL.MD');
    await expect(page.getByRole('tab', { name: 'Memory', exact: true })).toHaveAttribute('aria-selected', 'true');
    await openTab(page, 'Widget Appearance');
    await expect(page.getByRole('tab', { name: 'Website widget', exact: true })).toHaveAttribute('aria-selected', 'true');
  });

  test('Website widget lists only the viewer\'s Apps whose widget the agent answers in', async ({ page }) => {
    const bot = (id: string, appId: string, appName: string, isAppWidgetBot: boolean) => ({
      id, agentId: AGENT_ID, appId, appName, isAppWidgetBot, userId: `u-${id}`, xmppUsername: `${appId}_${id}`,
      status: 'on', joinedRooms: [], lastActiveAt: null, createdAt: '', updatedAt: '',
    });
    await fakeBackend(page, {
      botInstances: [
        bot('b1', OWNED_APP._id, OWNED_APP.displayName, true),
        bot('b2', OWNED_APP._id, OWNED_APP.displayName, false),
        bot('b3', 'e2eapp00000000000000other', 'Someone else\'s App', true),
      ],
    });
    await openTab(page, 'Website widget');
    const list = page.getByTestId('website-widget-apps');
    await expect(list.getByRole('listitem')).toHaveCount(1);
    await expect(list).toContainText(OWNED_APP.displayName);
    await expect(list.getByRole('link', { name: 'Open the AI assistant' })).toHaveAttribute(
      'href',
      `/app/admin/apps/${OWNED_APP._id}/assistant`,
    );
  });

  test('Website widget explains how to use the agent when no App widget uses it', async ({ page }) => {
    await fakeBackend(page);
    await openTab(page, 'Website widget');
    await expect(page.getByText('No App of yours uses E2E Agent for its website widget yet.')).toBeVisible();
  });

  test('Try it: a test conversation keeps its history and shows the sources used', async ({ page }) => {
    const { writes } = await fakeBackend(page);
    await openTab(page, 'Try it');
    const box = page.getByLabel('Type a message');
    await box.fill('Do you ship to Canada?');
    await box.press('Enter');
    await expect(page.getByText('Answer 1 to: Do you ship to Canada?')).toBeVisible();
    await expect(page.getByText('Answered with 2 knowledge excerpts')).toBeVisible();
    await expect(page.getByRole('link', { name: 'https://example.com/pricing' })).toBeVisible();

    await box.fill('and the price?');
    await page.getByRole('button', { name: 'Send', exact: true }).click();
    await expect(page.getByText('Answer 2 to: and the price?')).toBeVisible();
    const tries = writes.filter((w) => w.path.endsWith('/try'));
    expect(tries[1].body).toEqual({
      text: 'and the price?',
      history: [
        { role: 'user', content: 'Do you ship to Canada?' },
        { role: 'assistant', content: 'Answer 1 to: Do you ship to Canada?' },
      ],
    });

    await page.getByRole('button', { name: 'New conversation' }).click();
    await expect(page.getByText('Answer 1 to: Do you ship to Canada?')).toHaveCount(0);
  });

  test('Web Index shows pages that are stored but not searchable, and rebuilds them', async ({ page }) => {
    const { writes } = await fakeBackend(page);
    await openTab(page, 'Web Index');
    const health = page.getByTestId('knowledge-health');
    await expect(health).toContainText('Searchable knowledge: 3 pages, 1 documents, 40 chunks');
    await expect(health).toContainText('2 pages and 0 documents are stored but not searchable');
    await health.getByRole('button', { name: 'Rebuild index' }).click();
    await expect(page.getByText('Rebuilding the index for 2 items.')).toBeVisible();
    expect(writes.some((w) => w.path.endsWith('/knowledge/rebuild') && JSON.stringify(w.body) === '{"onlyMissing":true}')).toBe(true);
  });
});

test.describe('Agent Settings: Web Index sites kept up to date', () => {
  const site = {
    id: 'e2ewatch0000000000000001',
    url: 'https://example.com/docs',
    agentId: AGENT_ID,
    followLink: true,
    schedule: 'weekly',
    nextRunAt: '2026-10-20T10:00:00.000Z',
    pausedReason: null,
    lastRunAt: '2026-10-13T10:00:00.000Z',
    lastFinishedAt: '2026-10-13T10:05:00.000Z',
    lastStatus: 'completed',
    lastError: null,
    lastSkipReason: null,
    lastJobId: null,
    lastResult: { savedPages: 12, addedPages: 1, updatedPages: 3, unchangedPages: 8, removedPages: 2 },
    excludedCount: 0,
  };

  test('lists the site with its last refresh and saves a new schedule', async ({ page }) => {
    const { writes } = await fakeBackend(page, { watches: [site] });
    await openTab(page, 'Web Index');
    const row = page.getByTestId(`site-watch-${site.id}`);
    await expect(row).toContainText('https://example.com/docs');
    await expect(row).toContainText('whole site');
    await expect(row).toContainText('3 changed, 1 new, 2 removed');
    await row.getByRole('combobox', { name: `Refresh schedule for ${site.url}` }).selectOption('daily');
    await expect(page.getByText('Schedule saved')).toBeVisible();
    expect(writes.some((w) => w.method === 'PATCH' && w.path.endsWith(`/site-watches/${site.id}`) && JSON.stringify(w.body) === '{"schedule":"daily"}')).toBe(true);
  });

  test('Refresh now starts a refresh and shows it running', async ({ page }) => {
    await fakeBackend(page, { watches: [site] });
    await openTab(page, 'Web Index');
    await page.getByTestId(`site-watch-${site.id}`).getByRole('button', { name: 'Refresh now' }).click();
    await expect(page.getByText('Refresh started.')).toBeVisible();
    await expect(page.getByText('refreshing - 0 pages checked')).toBeVisible();
    await page.getByTestId(`site-watch-${site.id}`).getByRole('button', { name: 'Refresh now' }).click();
    await expect(page.getByText('A refresh of this site is already running.')).toBeVisible();
  });

  test('a paused site says why and how to resume', async ({ page }) => {
    await fakeBackend(page, { watches: [{ ...site, pausedReason: 'failures', lastStatus: 'failed', lastError: 'crawler unreachable' }] });
    await openTab(page, 'Web Index');
    await expect(page.getByTestId(`site-watch-${site.id}`)).toContainText('Paused after 3 failed refreshes: crawler unreachable');
  });

  test('Publish hook: creating a refresh key shows it once with the WordPress and curl instructions', async ({ page }) => {
    const { writes } = await fakeBackend(page, { watches: [site] });
    await openTab(page, 'Web Index');
    const hookBox = page.getByTestId('publish-hook');
    await hookBox.getByRole('button', { name: /Publish hook/ }).click();
    await expect(hookBox).toContainText('No refresh key yet.');
    await hookBox.getByRole('button', { name: 'Create key' }).click();
    await expect(hookBox.getByRole('textbox', { name: 'Refresh key' })).toHaveValue('erk_abc123e2efullkey');
    await expect(hookBox).toContainText('it is not shown again');
    await expect(hookBox).toContainText('Ethora AI Chatbot plugin');
    await expect(hookBox.locator('pre')).toContainText('Authorization: Bearer erk_abc123e2efullkey');
    await expect(hookBox.locator('pre')).toContainText('/v2/sources/refresh-hook');
    await expect(hookBox).toContainText('Refresh key erk_abc123... created');
    expect(writes.some((w) => w.method === 'POST' && w.path.endsWith('/sources/refresh-key'))).toBe(true);
  });

  test('the section stays hidden when no site is watched', async ({ page }) => {
    await fakeBackend(page);
    await openTab(page, 'Web Index');
    await expect(page.getByPlaceholder('https://example.com')).toBeEnabled();
    await expect(page.getByTestId('site-watches')).toHaveCount(0);
  });
});

test('the agent header shows its AI tokens this month', async ({ page }) => {
  await fakeBackend(page);
  await openTab(page, 'Persona');
  const chip = page.getByTestId('agent-ai-usage');
  await expect(chip).toHaveText('AI tokens this month: 48,352');
  await expect(chip).toHaveAttribute('title', /Agent replies: 40,000/);
  await expect(chip).toHaveAttribute('title', /Last month: 120,000/);
});
