// Diagnostic probe for an agent's Knowledge gaps and Answer checks tabs
// (Agent settings). API part: saves a few answer check questions, runs them,
// waits for the graded run, lists knowledge gaps and dismisses / reopens one.
// UI part: logs in and screenshots both tabs.
//
// Knowledge gaps come from real visitor chats; on a fresh agent the list is
// empty, which the probe reports but does not fail on. Answer check runs are
// real model calls charged to the agent's App (a few cents).
//
//   AGENT_ID=<agent the account owns> node ./agent-quality-probe.mjs
//
// Verdict line:
//   - QUALITY_OK    - every check passed
//   - QUALITY_FAIL  - one or more checks failed (listed as [fail] lines)

import { chromium } from 'playwright';
import { login } from './lib/auth.mjs';

const QA_BASE = process.env.QA_BASE || 'https://app.chat-qa.ethora.com';
const QA_API = process.env.QA_API || 'https://api.chat-qa.ethora.com';
const APP_ID = process.env.APP_ID || '646cc8dc96d4a4dc8f7b2f2d';
const TEST_EMAIL = process.env.TEST_EMAIL || 'test18491@test.ethora.com';
const TEST_PASSWORD = process.env.TEST_PASSWORD || 'TestPass123!';
const AGENT_ID = process.env.AGENT_ID;
const OUT_DIR = process.env.OUT_DIR || '/tmp/qa-debug';
const RUN_WAIT_MS = Number(process.env.RUN_WAIT_MS || 240000);

if (!AGENT_ID) {
  console.error('AGENT_ID is required (an agent the account owns)');
  process.exit(2);
}

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok });
  console.log(`[${ok ? 'ok' : 'fail'}] ${name}${detail ? ` - ${detail}` : ''}`);
};

const { token } = await login({ apiBase: QA_API, appId: APP_ID, email: TEST_EMAIL, password: TEST_PASSWORD });
const api = async (path, method = 'GET', body) => {
  const r = await fetch(`${QA_API}/v2${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: token },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: r.status, data: await r.json().catch(() => ({})) };
};
const agentPath = `/agents/${AGENT_ID}`;

// Answer checks
const questions = [
  { question: 'Can the website assistant pass a conversation to a real person?', expect: 'Yes, a person from the team can join the same conversation.' },
  { question: 'Are messages encrypted when stored?', expect: 'Yes, messages are encrypted at rest.' },
  { question: 'Do you have an office on the Moon?', expect: 'No; it should say it has no information about that rather than invent one.' },
];
const saved = await api(`${agentPath}/answer-checks`, 'PUT', { questions, nightly: true });
check('save answer checks', saved.status === 200 && saved.data.questions?.length === questions.length, `HTTP ${saved.status}`);

const before = await api(`${agentPath}/answer-checks`);
const prevRun = before.data.lastRun?.id || null;
const started = await api(`${agentPath}/answer-checks/run`, 'POST');
check('start a run', started.status === 202 || started.data.code === 'ANSWER_CHECKS_LIMITED', `HTTP ${started.status} ${started.data.result || started.data.code || ''}`);

let lastRun = null;
const until = Date.now() + RUN_WAIT_MS;
while (started.status === 202 && Date.now() < until) {
  await new Promise((r) => setTimeout(r, 8000));
  const now = await api(`${agentPath}/answer-checks`);
  if (now.data.lastRun && now.data.lastRun.id !== prevRun) {
    lastRun = now.data.lastRun;
    break;
  }
}
if (started.status === 202) {
  check('run finished and graded', Boolean(lastRun), lastRun ? `${lastRun.passed}/${lastRun.total} passed, ${lastRun.partial} partly` : 'timed out');
  for (const r of lastRun?.results || []) console.log(`    ${r.verdict.padEnd(7)} ${r.question} | ${r.reason}`);
  check('every question has a verdict', Boolean(lastRun) && lastRun.results.every((r) => ['pass', 'partial', 'fail'].includes(r.verdict)));
}

// Knowledge gaps
const gaps = await api(`${agentPath}/knowledge-gaps?status=all`);
check('list knowledge gaps', gaps.status === 200, `HTTP ${gaps.status}, open ${gaps.data.counts?.open ?? '?'}`);
for (const g of gaps.data.gaps || []) console.log(`    asked ${g.asked} ${g.coverage.padEnd(6)} ${g.status.padEnd(9)} ${g.question}`);
const first = (gaps.data.gaps || []).find((g) => g.status === 'open');
if (first) {
  const dismissed = await api(`${agentPath}/knowledge-gaps/${first.id}`, 'PATCH', { status: 'dismissed' });
  const reopened = await api(`${agentPath}/knowledge-gaps/${first.id}`, 'PATCH', { status: 'open' });
  check('dismiss and reopen a gap', dismissed.status === 200 && reopened.status === 200);
} else {
  console.log('[info] no open gaps on this agent (they come from visitor chats)');
}

// UI
const browser = await chromium.launch({ channel: 'chromium' });
const page = await browser.newPage({ viewport: { width: 1360, height: 1000 } });
page.on('response', (r) => {
  if (r.url().startsWith(QA_API) && r.status() >= 400) console.log(`[http] ${r.status()} ${r.request().method()} ${r.url()}`);
});
await page.goto(`${QA_BASE}/login`, { waitUntil: 'domcontentloaded' });
await page.fill('input[name="email"]', TEST_EMAIL);
await page.fill('input[name="password"]', TEST_PASSWORD);
await page.click('button[type="submit"]');
await page.waitForURL(/\/app\//, { timeout: 15000 }).catch(() => {});

const settingsUrl = `${QA_BASE}/app/admin/agents/${AGENT_ID}/settings`;
await page.goto(`${settingsUrl}?tab=${encodeURIComponent('Knowledge gaps')}`, { waitUntil: 'domcontentloaded' });
const gapsPanel = page.getByTestId('knowledge-gaps');
check('Knowledge gaps tab renders', await gapsPanel.waitFor({ timeout: 15000 }).then(() => true).catch(() => false));
await page.waitForTimeout(1500);
await page.screenshot({ path: `${OUT_DIR}/agent-unanswered.png`, fullPage: true });

await page.goto(`${settingsUrl}?tab=${encodeURIComponent('Answer checks')}`, { waitUntil: 'domcontentloaded' });
const checksPanel = page.getByTestId('answer-checks');
check('Answer checks tab renders', await checksPanel.waitFor({ timeout: 15000 }).then(() => true).catch(() => false));
await page.waitForTimeout(1500);
const rows = await page.getByTestId('answer-check-question').count();
check('saved questions are shown', rows === questions.length, `${rows} rows`);
await page.screenshot({ path: `${OUT_DIR}/agent-answer-checks.png`, fullPage: true });
await browser.close();

const failed = results.filter((r) => !r.ok);
console.log(`[verdict] ${failed.length ? 'QUALITY_FAIL' : 'QUALITY_OK'} (${results.length - failed.length}/${results.length})`);
console.log(`[screenshots] ${OUT_DIR}/agent-unanswered.png ${OUT_DIR}/agent-answer-checks.png`);
process.exit(failed.length ? 1 : 0);
