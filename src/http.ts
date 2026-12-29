import axios, { AxiosInstance } from 'axios';
import { actionLogout } from './actions';
import {
  AppTrustSafetyInfo,
  EvidenceCase,
  EvidenceCaseAction,
  EvidenceCasesResponse,
  EvidenceBulkBody,
  EvidenceBulkResponse,
  TsBlockedDomainsResponse,
  TsHubModerationItem,
  TsIpBlock,
  TsIpBlockBody,
  TsIpBlocksResponse,
  TsOverview,
  TsRule,
  TsRulesResponse,
  TsSuspendedUsersResponse,
  TsUserIpsResponse,
  ModerationAction,
  ModerationItem,
  ModerationItemsResponse,
  MyAge,
  ModelUserACL,
  OrderByType,
  SuspendUserBody,
  SuspensionResponse,
  SuspensionScope,
  ModelAppDefaulRooom,
  ModelAgent,
} from './models';
import {
  isRefreshFatalError,
  isSessionKilled,
  readStoredRefreshToken,
  refreshAuthTokens,
  setRefreshTransport,
  setTokenSink,
} from './authRefresh';

import { env } from './config/env';
import { attachRestartRetry } from './utils/serverRestart';
import { suspensionFromError } from './utils/suspension';
import { rewriteAccountIncompleteError } from './utils/createAppError';
export const httpTokens = {
  appJwt: '',
  _token: localStorage.getItem('token-538') || '',
  set refreshToken(token: string) {
    localStorage.setItem('refreshToken-538', token);
  },
  get refreshToken() {
    return readStoredRefreshToken();
  },
  set token(newToken: string) {
    localStorage.setItem('token-538', newToken);
    this._token = newToken;
  },
  get token() {
    return localStorage.getItem('token-538') || this._token;
  }
};

// Use relative URLs in development to leverage Vite proxy, full URLs in production
const getBaseURL = (envVar: string | undefined, defaultPath: string) => {
  if (import.meta.env.DEV) {
    // In development, use relative URLs to go through Vite proxy
    return defaultPath;
  }
  // In production, use the full URL from env
  return envVar || defaultPath;
};

export const http = axios.create({
  baseURL: getBaseURL(env.VITE_API, '/v1'),
  timeout: 30000, // 30 seconds timeout
});

export const httpV2 = axios.create({
  baseURL: getBaseURL(env.VITE_API_V2, '/v2'),
  timeout: 30000, // 30 seconds timeout
});

// v2 client that authenticates as "app" (appJwt) and does NOT do user refresh/logout flows.
export const httpV2App = axios.create({
  baseURL: getBaseURL(env.VITE_API_V2, '/v2'),
  timeout: 30000,
});

function getAppJwt(): string {
  let appJwt = httpTokens.appJwt;
  if (!appJwt && typeof window !== 'undefined' && (window as any).useAppStore) {
    const appToken = (window as any).useAppStore.getState()?.currentApp?.appToken;
    if (appToken) {
      appJwt = appToken;
      httpTokens.appJwt = appToken;
    }
  }
  return appJwt || '';
}

function getCurrentAppId(): string {
  if (typeof window !== 'undefined' && (window as any).useAppStore) {
    const currentApp = (window as any).useAppStore.getState()?.currentApp;
    return currentApp?._id || currentApp?.appId || '';
  }
  return '';
}

const AUTH_WHITELIST: Array<string | RegExp> = [
  '/apps/get-config', // App config doesn't require user auth
  '/users/login-with-email',
  '/users/login',
  '/users/login/mfa', // second login step: app-JWT auth like login-with-email
  '/users/login/handoff', // ethora.com Get Access handoff: app-JWT auth like login-with-email
  '/users/wallet/challenge',
  '/users/wallet/sign-in',
  /^\/users\/checkEmail\//,
  '/users/sign-up-with-email',
  '/v2/users/sign-up-with-email', // V2 signup endpoint
  '/users/sign-up-resend-email',
  '/users/forgot',
  '/users/reset',
];

function isWhitelisted(url: string | undefined, method?: string) {
  if (!url) return false;
  if (url === '/users' && method && method.toLowerCase() === 'post') {
    return true;
  }
  return AUTH_WHITELIST.some((rule) => {
    if (typeof rule === 'string') {
      return url === rule;
    }
    return (rule as RegExp).test(url);
  });
}

function shouldInjectAppIdInBody(url: string | undefined, method?: string) {
  if (!url) return false;
  const m = (method || 'get').toLowerCase();
  if (url === '/users' && m === 'post') return true;
  if (url === '/users/login' && m === 'post') return true;
  if (url === '/users/login-with-email' && m === 'post') return true;
  if (url === '/users/login/mfa' && m === 'post') return true;
  if (url === '/users/login/handoff' && m === 'post') return true;
  if (url === '/users/wallet/challenge' && m === 'post') return true;
  if (url === '/users/wallet/sign-in' && m === 'post') return true;
  if (url === '/users/sign-up-with-email' && m === 'post') return true;
  if (url === '/users/sign-up-resend-email' && m === 'post') return true;
  if (url === '/users/forgot' && m === 'post') return true;
  return false;
}

function shouldInjectAppIdInQuery(url: string | undefined, method?: string) {
  if (!url) return false;
  const m = (method || 'get').toLowerCase();
  return m === 'get' && /^\/users\/checkEmail\//.test(url);
}

function attachAuthInterceptors(client: AxiosInstance) {
  client.interceptors.request.use((config) => {
    if (config.url === '/users/login/refresh') {
      return config;
    }

    if (isWhitelisted(config.url, config.method)) {
      config.headers = config.headers || {};
      const appId = getCurrentAppId();

      if (shouldInjectAppIdInBody(config.url, config.method)) {
        const body =
          config.data && typeof config.data === 'object' && !(config.data instanceof FormData)
            ? config.data
            : {};
        if (!(body as any).appId && appId) {
          (body as any).appId = appId;
        }
        config.data = body;
      }

      if (shouldInjectAppIdInQuery(config.url, config.method)) {
        const params = config.params && typeof config.params === 'object' ? config.params : {};
        if (!(params as any).appId && appId) {
          (params as any).appId = appId;
        }
        config.params = params;
      }

      // Keep legacy appJwt auth for backward compatibility during migration.
      let appJwt = httpTokens.appJwt;
      if (!appJwt && typeof window !== 'undefined' && (window as any).useAppStore) {
        const appToken = (window as any).useAppStore.getState()?.currentApp?.appToken;
        if (appToken) {
          appJwt = appToken;
          httpTokens.appJwt = appToken; // Cache it for next time
        }
      }
      
      if (appJwt) {
        (config.headers as any).Authorization = appJwt;
      }

      if (!appId && !appJwt) {
        console.warn('App context is not set. Public auth bootstrap requests should include appId; legacy appJwt fallback is also unavailable.');
      }
      return config;
    }

    config.headers = config.headers || {};
    (config.headers as any).Authorization = httpTokens.token;
    return config;
  }, null);

  client.interceptors.response.use(null, async (error) => {
    rewriteAccountIncompleteError(error);
    // 403 USER_SUSPENDED: the account is suspended. Never retried or
    // refreshed (the refresh endpoint answers the same). For a signed-in call,
    // the token refresh included, the session is torn down through the normal
    // logout path and the user lands on /account-suspended; actionLogout runs
    // once, so parallel refusals cannot loop. Login calls (whitelisted, no
    // session yet) are left to the login screen, which shows the notice itself.
    const suspension = suspensionFromError(error);
    if (suspension) {
      if (!isWhitelisted(error.config?.url, error.config?.method)) {
        actionLogout(suspension);
      }
      return Promise.reject(error);
    }

    if (!error.response || error.response.status !== 401) {
      return Promise.reject(error);
    }
    const request = error.config;
    const url = request.url;

    if (
      url === '/users/login/refresh' ||
      url === '/users/login-with-email' ||
      url === '/users/login' ||
      url === '/users/login/mfa' ||
      url === '/users/login/handoff' ||
      url === '/users/wallet/challenge' ||
      url === '/users/wallet/sign-in' ||
      url === '/users/reset' ||
      // A wrong current password / code is a 401 by design, not a stale session.
      url === '/users/me/password' ||
      url.startsWith('/users/me/mfa')
    ) {
      return Promise.reject(error);
    }

    if ((request as { _retry?: boolean })._retry) {
      return Promise.reject(error);
    }
    (request as { _retry?: boolean })._retry = true;

    try {
      await refreshOnce();
      return client(request);
    } catch (err) {
      if (isRefreshFatalError(err)) {
        actionLogout();
      }
      return Promise.reject(err);
    }
  });
}


export function refreshOnce(): Promise<unknown> {
  return refreshAuthTokens();
}

attachAuthInterceptors(http);
attachAuthInterceptors(httpV2);
// After the auth interceptors: a server restart / update window is waited out
// (reads) instead of surfacing as an error or a logout.
attachRestartRetry(http);
attachRestartRetry(httpV2);
attachRestartRetry(httpV2App);

// App-auth for certain admin actions (do NOT refresh/logout user on 401 here).
httpV2App.interceptors.request.use((config) => {
  config.headers = config.headers || {};
  (config.headers as any).Authorization = getAppJwt();
  return config;
}, null);

setRefreshTransport((url, body, config) => http.post(url, body, config));
setTokenSink(({ token, refreshToken }) => {
  // Never resurrect a logged-out session: if a logout already started here,
  // or another tab cleared the stored refresh token, a late-resolving
  // rotation must NOT write its tokens back into localStorage - that
  // reappearing token is what fed the login-screen redirect/reload loop.
  if (isSessionKilled() || !readStoredRefreshToken()) {
    return;
  }
  httpTokens.token = token;
  httpTokens.refreshToken = refreshToken;
});

export const refreshToken = async () => {
  await refreshAuthTokens();
  return httpTokens;
};

export async function singin() {
  return new Promise((resolve, _reject) => {
    setTimeout(() => resolve(true), 2000);
  });
}

export function httpGetConfig(domainName?: string) {
  let path = '/apps/get-config';
  if (domainName) {
    path += `?domainName=${domainName}`;
  }

  // Bounded so a dead API shows the startup failure screen (App.tsx) instead
  // of an endless spinner.
  return http.get(path, { timeout: 15000 });
}

export function httpLoginWithEmail(email: string, password: string) {
  return http.post('/users/login-with-email', { email, password });
}

export function httpLogout() {
  return http.post('/users/logout');
}

// Ends the session a social registration minted. POST /users returns its own
// token pair, but the web app logs in right after for the full login payload,
// so that first pair would sit unused and show up as an "other session" on
// the next password change. Sent with that pair's token on a bare request:
// the interceptors would put the current session's token in its place.
// Best effort; a failure only leaves the old behaviour.
export function httpDiscardSession(token?: string) {
  if (!token) return Promise.resolve();
  return axios
    .post('/users/logout', null, {
      baseURL: http.defaults.baseURL,
      headers: { Authorization: token },
      timeout: 10000,
    })
    .then(() => undefined)
    .catch(() => undefined);
}

export function httpGetOneUser() {
  return http.get('/users/me');
}

export function httpGetOneUserWallet(wallet: string) {
  return http.get(`/users/profile/${wallet}`);
}

export function httpCreateNewApp(displayName: string, extra?: { onboardingGoal?: string }) {
  // createDefaultChat: true preserves the admin-panel first-run UX (the
  // operator lands in a "Main chat" room after creation). The backend
  // default is OFF so external API callers get an empty app, but the
  // panel explicitly opts in here.
  return http.post(`/apps`, { displayName, createDefaultChat: true, ...(extra || {}) });
}

// Start screen: the goal picked, and the self-hosted page's "Talk to us"
// (lands in the signup report as a lead).
export function httpRecordOnboarding(body: { goal?: string; talkToUs?: boolean }) {
  return httpV2.post('/users/me/onboarding', body);
}

export interface GetAppsPaginator {
  limit?: number;
  offset?: number;
  order?: 'asc' | 'desc';
  orderBy?: OrderByType;
}
export function httpGetApps({
  limit = 10,
  offset = 0,
  order = 'asc',
  orderBy = 'displayName',
}: GetAppsPaginator) {
  return http.get(
    `/apps?limit=${limit}&offset=${offset}&order=${order}&orderBy=${orderBy}`
  );
}

export function httpGetApp(id: string) {
  return http.get(`/apps/${id}`);
}

export function httpUpdateApp(appId: string, options: any) {
  return http.put(`/apps/${appId}`, {
    ...options,
  });
}

// AI tokens from the per-App ledger: totals by purpose (kind), agent, model and
// day for [from, to) in UTC days, plus month to date.
export interface AiUsageRow {
  calls: number;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  cachedInputTokens: number;
  estimatedTokens: number;
  costUsd?: number; // USD, 2612+
}
export interface AppAiUsage {
  from: string;
  to: string;
  monthToDate: number;
  total: AiUsageRow & { chatTokens: number; embeddingTokens: number };
  byKind: (AiUsageRow & { kind: string })[];
  byAgent: (AiUsageRow & { agentId: string | null; agentName?: string | null })[];
  byModel: (AiUsageRow & { model: string })[];
}

export function httpGetAppAiUsage(appId: string, from: string, to: string) {
  return httpV2.get<{ ok: boolean; result: AppAiUsage }>(`/apps/${appId}/ai-usage`, { params: { from, to } });
}

// The App's daily AI token cap and today's use (owner, App admin or server token).
// dailyTokenCap 0 = no cap; appDailyTokenCap null = the App follows the server
// default. state: 'warning' from `warnAt` of the cap, 'paused' at the cap.
export interface AppAiBudget {
  appId: string;
  dailyTokenCap: number;
  capSource: 'app' | 'server';
  appDailyTokenCap: number | null;
  usedToday: number;
  remaining: number | null;
  state: 'ok' | 'warning' | 'paused';
  warnAt: number;
  resetsAt: string;
  countedKinds: string[];
  // Why the App is paused: tokens (`cap`), its dollar cap (`cost_cap`), the
  // server's dollar cap (`server_cap`) or the App is archived.
  reason?: 'cap' | 'cost_cap' | 'server_cap' | 'app_inactive' | null;
  // Dollars (USD), 2612+: today's AI spend and the daily cost caps.
  costUsedTodayUsd?: number;
  dailyCostCapUsd?: number;
  costCapSource?: 'app' | 'server';
  appDailyCostCapUsd?: number | null;
  serverDailyCostCapUsd?: number;
  serverCostUsedTodayUsd?: number;
  // Daily Web Index embedding allowance: pages past it are indexed on a later
  // day. Absent from APIs before it existed.
  indexing?: {
    dailyTokenCap: number;
    capSource: 'app' | 'server';
    appDailyTokenCap: number | null;
    reservedToday: number;
  };
}

export function httpGetAppAiBudget(appId: string) {
  return httpV2.get<{ ok: boolean; result: AppAiBudget }>(`/apps/${appId}/ai-budget`);
}

// Each token cap: tokens, 0 for none, null for the server default; the cost
// cap: USD (an owner may only lower the server default). Omitted = unchanged.
export function httpSetAppAiBudget(appId: string, caps: { dailyTokenCap?: number | null; dailyIndexingTokenCap?: number | null; dailyCostCapUsd?: number | null }) {
  return httpV2.patch<{ ok: boolean; result: AppAiBudget }>(`/apps/${appId}/ai-budget`, caps);
}

// AI model settings of an App (backend modules/aiModels). A model is named by
// a "model ref": a bare id on the server's primary endpoint, or prefixed with
// its provider (anthropic:, bedrock:, extra:, custom:).
export type AiModelTier = 'economy' | 'standard' | 'premium';
export interface AiModelOption {
  ref: string;
  label: string;
  provider: 'openai' | 'anthropic' | 'bedrock' | 'extra' | 'custom';
  tier: AiModelTier;
  inputPrice: number; // USD per million tokens
  outputPrice: number;
  recommended: boolean;
  available: boolean;
  unavailableReason: 'paid_plan' | null;
}
export interface AppAiSettings {
  chatModel: string; // '' = the server default
  serverDefault: string;
  providersReachable: boolean;
  custom: { enabled: boolean; baseUrl: string; model: string; hasKey: boolean; updatedAt: string | null };
  // Message translation in the App's chats (model '' = the server default).
  translation?: { enabled: boolean; model: string };
  access: { premiumAllowed: boolean; customAllowed: boolean; gated: boolean; plan: string; multiTenantWarning: boolean };
  models: AiModelOption[];
}
export interface AppAiSettingsUpdate {
  chatModel?: string;
  // apiKey: a string sets it, '' removes it, absent keeps it.
  custom?: { enabled?: boolean; baseUrl?: string; model?: string; apiKey?: string };
  translation?: { enabled?: boolean; model?: string };
}

export function httpGetAppAiSettings(appId: string) {
  return httpV2.get<{ ok: boolean; result: AppAiSettings }>(`/apps/${appId}/ai-settings`);
}

export function httpSetAppAiSettings(appId: string, body: AppAiSettingsUpdate) {
  return httpV2.put<{ ok: boolean; result: AppAiSettings }>(`/apps/${appId}/ai-settings`, body);
}

// Hosted plans (backend modules/billing). `enabled` is false on self-hosted
// installs, which never sell plans.
export type BillingPlanId = 'free' | 'ai_assistant' | 'small_business' | 'enterprise';
export type BillingInterval = 'month' | 'year';
export interface BillingLimits {
  mau: number | null; // null = unlimited
  concurrentConnections: number | null;
}
export interface BillingPlan {
  id: BillingPlanId;
  selfServe: boolean;
  trialDays: number;
  limits: BillingLimits;
  prices: Partial<Record<BillingInterval, { amount: number; currency: string }>>; // amount in cents
}
export interface BillingApp {
  appId: string;
  displayName: string;
  plan: BillingPlanId;
  interval: BillingInterval | null;
  status: string | null;
  currentPeriodEnd: string | null;
  trialEnd: string | null;
  cancelAtPeriodEnd: boolean;
  lastPaymentFailedAt: string | null;
  limits: BillingLimits;
  mau: number | null;
}
export interface BillingOverview {
  enabled: boolean;
  plans: BillingPlan[];
  apps: BillingApp[];
  trialAvailable: boolean;
}

export function httpGetBilling() {
  return httpV2.get<{ ok: boolean; result: BillingOverview }>('/billing');
}

// Returns the Stripe Checkout URL to send the browser to.
export function httpStartBillingCheckout(appId: string, plan: BillingPlanId, interval: BillingInterval) {
  return httpV2.post<{ ok: boolean; result: { url: string; trial: boolean } }>(`/apps/${appId}/billing/checkout`, { plan, interval });
}

// Returns the Stripe Customer Portal URL (change plan, cancel, card, invoices).
export function httpOpenBillingPortal() {
  return httpV2.post<{ ok: boolean; result: { url: string } }>('/billing/portal');
}

// One agent's tokens this UTC month across every App it answers in (owner only).
export interface AgentAiUsage {
  month: string;
  monthToDate: number;
  lastMonth: number;
  byKind: { kind: string; totalTokens: number; calls: number }[];
}

export function httpGetAgentAiUsage(agentId: string) {
  return httpV2.get<{ ok: boolean; result: AgentAiUsage }>(`/agents/${agentId}/ai-usage`);
}

// Whether the agent's heartbeat runs and, if not, why (owner only).
export type AgentHeartbeatState = 'off' | 'no-schedule' | 'invalid-schedule' | 'no-bot' | 'no-rooms' | 'idle-rooms' | 'running';
export interface AgentHeartbeatStatus {
  enabled: boolean;
  schedule: string;
  description: string | null;
  state: AgentHeartbeatState;
  abandonAfterHours: number;
  roomsTotal: number;
  lastRunAt: string | null;
  rooms: { room: string; title: string; lastRunAt: string | null; lastHumanAt: string | null; skipped: 'idle' | null }[];
}

export function httpGetAgentHeartbeat(agentId: string) {
  return httpV2.get<{ ok: boolean; result: AgentHeartbeatStatus }>(`/agents/${agentId}/heartbeat`);
}

export function httpGetGraphStatistic(
  appId: string,
  startDate: string,
  endDate: string
) {
  const params = new URLSearchParams();
  params.append('startDate', startDate);
  params.append('endDate', endDate);

  return http.get(`/apps/graph-statistic/${appId}?${params}`);
}

// The Statistics page of one App as a CSV file (owner or admin of the App).
export function httpStatisticsCsv(appId: string, startDate: string, endDate: string) {
  const params = new URLSearchParams({ startDate, endDate });
  return http.get<Blob>(`/apps/graph-statistic/${appId}/csv?${params}`, { responseType: 'blob' });
}

export function httpUploadFirebaseServiceAccount(appId: string, file: File) {
  const fd = new FormData();
  fd.append('firebaseServiceAccount', file);
  return http.post(`/push/firebase-service-account/${appId}`, fd);
}

// Idempotent: succeeds even when no service account was uploaded.
export function httpDeleteFirebaseServiceAccount(appId: string) {
  return http.delete(`/push/firebase-service-account/${appId}`);
}

export type ApnsEnvironment = 'sandbox' | 'production';

export interface ApnsKeyUpload {
  file: File;
  keyId: string;
  teamId: string;
  environment: ApnsEnvironment;
  bundleId: string;
}

export function httpUploadApnsKey(appId: string, input: ApnsKeyUpload) {
  const fd = new FormData();
  fd.append('apnsKey', input.file);
  fd.append('keyId', input.keyId);
  fd.append('teamId', input.teamId);
  fd.append('environment', input.environment);
  fd.append('bundleId', input.bundleId);
  return http.post(`/push/apns/${appId}`, fd);
}

export function httpDeleteApnsKey(appId: string) {
  return http.delete(`/push/apns/${appId}`);
}


export interface PushPlatformState {
  enabled: boolean;
  todayCount: number;
  quota: number;
}

export function httpGetPushPlatform(appId: string) {
  return http.get<PushPlatformState>(`/push/platform/${appId}`);
}

export function httpSetPushPlatform(appId: string, enabled: boolean) {
  return http.put<PushPlatformState>(`/push/platform/${appId}`, { enabled });
}

export function httpPostFile(file: File) {
  const fd = new FormData();
  fd.append('files', file);
  return http.post('/files', fd);
}

export type UsersLifecycleFilter = { status?: 'archived' | 'suspended'; includeArchived?: boolean };

export function httpGetUsers(
  appId: string,
  limit: number = 10,
  offset: number = 0,
  orderBy: OrderByType = 'lastName',
  order: 'asc' | 'desc' = 'asc',
  // Lifecycle filter, wired in ethora-backend 2607+:
  //   status='archived' -> only archived users (restore screen)
  //   status='suspended' -> only suspended users
  //   includeArchived=true -> active + archived
  //   default -> active only (current behavior)
  lifecycle?: UsersLifecycleFilter,
  // access='admin' -> only users who can act in the admin panel for this app
  // (any management permission, the app owner, platform super admins).
  access?: 'admin',
  // tag -> only users carrying this tag
  tag?: string
) {
  const params = new URLSearchParams({
    limit: String(limit),
    offset: String(offset),
    orderBy,
    order,
  });
  if (lifecycle?.status) params.set('status', lifecycle.status);
  if (lifecycle?.includeArchived) params.set('includeArchived', 'true');
  if (access) params.set('access', access);
  if (tag) params.set('tag', tag);
  return http.get(`/users/${appId}?${params.toString()}`);
}

// Tags in use on the app's users, with counts (most used first).
export function httpGetAppUserTags(appId: string) {
  return http.get<{ items: Array<{ tag: string; count: number }>; total: number }>(`/users/tags/${appId}`);
}

export function httpTagsAdd(appId: string, usersIdList: string[], tagsList: string[]) {
  return http.post(`/users/tags-add/${appId}`, { usersIdList, tagsList });
}

export function httpTagsDelete(appId: string, usersIdList: string[], tagsList: string[]) {
  return http.post(`/users/tags-delete/${appId}`, { usersIdList, tagsList });
}

// Admin-side edit of one user of the app (name, description); validated
// server-side by the same schema as self-update.
export function httpUpdateAppUser(appId: string, userId: string, body: { firstName?: string; lastName?: string; description?: string }) {
  return http.put(`/users/${encodeURIComponent(appId)}/${encodeURIComponent(userId)}`, body);
}

// "Remove admin access": every ACL grant on the app turned off; the account
// and its login stay. Refused for the caller and for the app owner.
export function httpRevokeUserAccess(appId: string, userId: string) {
  return httpV2.delete<{ success: boolean; hadAccess: boolean; superAdminCleared: boolean }>(
    `/apps/${encodeURIComponent(appId)}/users/${encodeURIComponent(userId)}/access`
  );
}

export type AppCollaboratorRole = 'admin' | 'userManager' | 'analyst';
export type AppCollaborator = {
  userId: string;
  email: string;
  firstName: string;
  lastName: string;
  role: AppCollaboratorRole | 'owner' | 'custom';
  isOwner: boolean;
  isAppUser: boolean;
  // Set while the account is suspended (docs/TRUST_AND_SAFETY.md section 16).
  suspended?: boolean;
};
export type AppCollaboratorInvite = {
  userId: string;
  email: string;
  firstName: string;
  lastName: string;
  role: AppCollaboratorRole;
  created: boolean;
  hadAccess: boolean;
  emailSent: boolean;
  // Returned when the server cannot e-mail it: single use, 24 hours.
  setPasswordUrl?: string;
};

export function httpListAppCollaborators(appId: string) {
  return httpV2.get<{ items: AppCollaborator[]; total: number }>(`/apps/${encodeURIComponent(appId)}/collaborators`);
}

export function httpInviteAppCollaborator(
  appId: string,
  body: { email: string; role: AppCollaboratorRole; firstName?: string; lastName?: string }
) {
  return httpV2.post<AppCollaboratorInvite>(`/apps/${encodeURIComponent(appId)}/collaborators`, body);
}

export function httpRemoveAppCollaborator(appId: string, userId: string) {
  return httpV2.delete<{ success: boolean; userId: string }>(
    `/apps/${encodeURIComponent(appId)}/collaborators/${encodeURIComponent(userId)}`
  );
}

export function httpDeleteManyUsers(appId: string, usersIdList: Array<string>) {
  return http.post(`/users/delete-many-with-app-id/${appId}`, { usersIdList });
}

export function httpResetPasswords(appId: string, usersIdList: Array<string>) {
  return http.post<{
    ok: boolean;
    emailSent: boolean;
    setPasswordLinks?: Array<{ userId: string; email: string; setPasswordUrl: string }>;
    failedUsers?: Array<{ userId: string; email: string }>;
  }>(`/users/reset-passwords-with-app-id/${appId}`, { usersIdList });
}

export function httpCraeteUser(
  appId: string,
  {
    email,
    firstName,
    lastName,
    password,
  }: {
    email: string;
    firstName: string;
    lastName: string;
    // Optional. When sent, the server stores it as the user's permanent
    // sign-in password instead of mailing out a generated temp one.
    password?: string;
  }
) {
  return http.post(`/users/create-with-app-id/${appId}`, {
    email,
    firstName,
    lastName,
    ...(password ? { password } : {}),
  });
}

export function httpUpdateOneUser(appId: string, userId: string, options: any) {
  return http.put(`/users/${appId}/${userId}`, {
    ...options,
  });
}

export function httpTagsSet(
  appId: string,
  {
    usersIdList,
    tagsList,
  }: { usersIdList: Array<string>; tagsList: Array<string> }
) {
  return http.post(`/users/tags-set/${appId}`, {
    usersIdList,
    tagsList,
  });
}

export function httpUpdateAcl(
  appId: string,
  userId: string,
  acl: ModelUserACL
) {
  const _acl = JSON.parse(JSON.stringify(acl));

  delete _acl.createdAt;
  delete _acl.appId;
  delete _acl.userId;
  delete _acl._id;
  delete _acl.__v;
  delete _acl.updatedAt;
  delete _acl.application.appCreate.disabled;
  delete _acl.application.appPush.disabled;
  delete _acl.application.appSettings.disabled;
  delete _acl.application.appStats.disabled;
  delete _acl.application.appTokens.disabled;
  delete _acl.network.netStats.disabled;

  return http.put(`/users/acl/${appId}/${userId}`, {
    ..._acl,
  });
}

export const httpCheckEmailExist = (email: string) => {
  return http.get(`/users/checkEmail/${email}`, {
    params: {
      appId: getCurrentAppId(),
    },
  });
};

export const httpRegisterSocial = (
  idToken: string,
  accessToken: string,
  authToken: string,
  loginType: string,
  signUpPlan?: string,
  utm?: string,
) => {
  return http.post('/users', {
    appId: getCurrentAppId(),
    idToken,
    accessToken,
    loginType,
    authToken: authToken,
    signupPlan: signUpPlan,
    utm,
  });
};

export const httpLoginSocial = (
  idToken: string,
  accessToken: string,
  loginType: string,
  authToken: string = 'authToken'
) => {
  return http.post(`/users/login`, {
    appId: getCurrentAppId(),
    idToken,
    accessToken,
    loginType,
    authToken,
  });
};

// Wallet sign-in: sign the challenge message unchanged. A challenge is single
// use, so ask for a new one on every attempt. An unknown wallet is registered.
export function httpWalletChallenge(walletAddress: string) {
  return httpV2.post<{ message: string }>('/users/wallet/challenge', { walletAddress });
}

export function httpWalletSignIn(body: {
  walletAddress: string;
  message: string;
  signature: string;
  utm?: string;
}) {
  return httpV2.post('/users/wallet/sign-in', body);
}

export const httpRegisterWithEmail = (
  email: string,
  firstName: string,
  lastName: string,
  utm?: string,
  signUpPlan?: string
) => {
  const body = signUpPlan
    ? {
        appId: getCurrentAppId(),
        email,
        firstName,
        lastName,
        signupPlan: signUpPlan,
        utm,
      }
    : {
        appId: getCurrentAppId(),
        email,
        firstName,
        lastName,
        utm,
      };
  return http.post('/users/sign-up-with-email', body);
};

export const httpRegisterWithEmailV2 = (
  email: string,
  password: string,
  cfToken: string,
  firstName: string,
  lastName: string,
  utm?: string,
  signUpPlan?: string
) => {
  const body = signUpPlan
    ? {
        appId: getCurrentAppId(),
        email,
        password,
        cfToken,
        firstName,
        lastName,
        signupPlan: signUpPlan,
        utm,
      }
    : {
        appId: getCurrentAppId(),
        email,
        password,
        cfToken,
        firstName,
        lastName,
        utm,
      };
  return httpV2.post('/users/sign-up-with-email', body);
};

export async function httpResendLink(email: string) {
  return await http.post('/users/sign-up-resend-email', {
    appId: getCurrentAppId(),
    email,
  });
}

export async function httpPostForgotPassword(email: string) {
  return await http.post('/users/forgot', {
    appId: getCurrentAppId(),
    email,
  });
}

export async function httpResetPassword(token: string, password: string, mfaCode?: string) {
  return await http.post('/users/reset', {
    token,
    password,
    ...(mfaCode ? { mfaCode } : {}),
  });
}

export function httpUpdateUser(fd: FormData) {
  return http.put('/users', fd);
}

// Same endpoint as httpUpdateUser, sent as JSON instead of multipart: the
// language pickers update one scalar and have no avatar to carry, and a
// FormData body would make every unrelated field arrive as a string.
//
// Takes a partial so either preference can be written on its own — the API
// leaves untouched fields alone, and sending both would make one picker
// silently rewrite the other's value.
export function httpUpdateUserLanguages(languages: {
  appLanguage?: string;
  chatLanguage?: string;
}) {
  return http.put('/users', languages);
}

export function getPublicProfile(walletAddress: string, token: string = '') {
  if (token) {
    return http.get(`/users/profile/${walletAddress}/${token}`);
  } else {
    return http.get(`/users/profile/${walletAddress}`);
  }
}

export function getDocuments(walletAddress: string) {
  return http.get(`/docs/${walletAddress}`);
}

export async function postDocument(documentName: string, file: File) {
  const filePostResutlt = await httpPostFile(file);
  const fileLocation = filePostResutlt.data.results[0].location;
  return http.post('/docs', { documentName, files: [fileLocation] });
}

export function deleteDocuments(id: string) {
  return http.delete(`/docs/${id}`);
}

export async function applyReferalCode(id: string) {
  return http.post('/referral', { referrerId: id });
}

export function createSharedLink(data: any) {
  return http.post('/shareLink/', data);
}

export function getSharedLinks() {
  return http.get('/shareLink/');
}

export function deleteSharedLink(token: string) {
  return http.delete(`/shareLink/${token}`);
}

export function updateMe(data: any) {
  return http.put('/users', data);
}

// Users the caller has blocked in 1-1 private chats (GET), and unblock (DELETE
// by the peer's xmppUsername). See ethora-backend chat.block controller.
export function getBlockedUsers() {
  return http.get('/chats/blocked');
}

export function httpGetMyChat(chatName: string) {
  return http.get(`/chats/my/${encodeURIComponent(chatName)}`);
}

export function unblockUser(xmppUsername: string) {
  return http.delete(`/chats/blocked/${encodeURIComponent(xmppUsername)}`);
}

export function getShareDoc(token: string) {
  return http.get(`/docs/share/${token}`);
}

export function getExportMyData() {
  return http.get('/users/exportData', { responseType: 'arraybuffer' });
}

export function getExportCsv(id: string) {
  return http.get(`/users/export/${id}`, { responseType: 'arraybuffer' });
}

export function getExportAppsCsv() {
  return http.get(`/apps/stat-csv`, { responseType: 'arraybuffer' });
}

export function deleteMe() {
  return http.delete('/users');
}

export function setPermanentPassword(tempPassword: string, password: string) {
  return http.post('/users/set-permanent-password-with-temp-password', {
    tempPassword,
    password,
  });
}

export function createAppChat(appId: string, title: string, pinned: boolean, autoJoin = true) {
  return http.post(`/apps/create-app-chat/${appId}`, {
    title,
    pinned,
    autoJoin,
  });
}

// Per-chat defaults of an app chat; only autoJoin (new members join it).
// `jid` is the room name <appId>_<chatId> from the default rooms list.
export function updateAppChatDefaults(appId: string, jid: string, settings: { autoJoin: boolean }) {
  return http.patch<{ result: ModelAppDefaulRooom }>(`/apps/${appId}/chats/${encodeURIComponent(jid)}/defaults`, settings);
}

export function getDefaultRooms(appId: string) {
  return http.get(`/apps/get-default-rooms/app-id/${appId}`);
}

export function deleteApp(appId: string) {
  return http.delete(`/apps/${appId}`);
}

export function deleteDefaultRooms(appId: string, chatJid: string) {
  return http.delete(`/apps/delete-app-chat/${appId}`, {
    data: {
      chatJid,
    },
  });
}

// v2 chats broadcast (async job)
export function httpBroadcastChatsV2(payload: {
  text: string;
  allRooms?: boolean;
  chatNames?: string[];
  chatIds?: string[];
  metadata?: any;
  dryRun?: boolean;
}) {
  return httpV2App.post('/chats/broadcast', payload);
}

export function httpGetBroadcastChatsJobV2(jobId: string) {
  return httpV2App.get(`/chats/broadcast/${jobId}`);
}

// Owner/admin opens a 1-1 private chat between two OTHER users of an app they
// manage (POST /v2/apps/:appId/chats/private). `members` are the two users'
// ids or xmppUsernames; the backend prefixes bare ids with `${appId}_`. Same
// room/name/DB shape as the user-facing POST /v1/chats/private, so it is
// idempotent: re-creating an existing pair returns `{ created: false }` with
// the existing room. `e2ee: true` targets the pair's encrypted room and
// requires the app to have e2ee enabled. Authenticated as the owner (httpV2),
// which the backend's `tenantActor` accepts for a dashboard app owner.
export function httpCreatePrivateChatForUsersV2(
  appId: string,
  members: [string, string],
  e2ee: boolean = false
) {
  return httpV2.post<{
    created: boolean;
    result: {
      name: string;
      members: Array<{ _id: string; firstName?: string; lastName?: string; xmppUsername?: string }>;
    };
  }>(`/apps/${encodeURIComponent(appId)}/chats/private`, { members, e2ee });
}

export interface ModelChatMember {
  _id: string;
  firstName?: string;
  lastName?: string;
  description?: string;
  profileImage?: string;
  profilePicture?: string;
  xmppUsername?: string;
  // Set while the account is suspended (docs/TRUST_AND_SAFETY.md section 16).
  suspended?: boolean;
}

export async function httpGetAppChatMembersV2(
  appId: string,
  chatName: string
): Promise<ModelChatMember[]> {
  const limit = 100;
  for (let offset = 0; ; offset += limit) {
    const { data } = await httpV2.get<{
      items: Array<{ name: string; members?: ModelChatMember[] }>;
      total: number;
    }>(`/apps/${encodeURIComponent(appId)}/chats`, {
      params: { limit, offset, includeMembers: true },
    });
    const chat = data.items.find((c) => c.name === chatName);
    if (chat) return chat.members || [];
    if (!data.items.length || offset + limit >= data.total) return [];
  }
}

export function httpRemoveAppChatMembersV2(
  appId: string,
  chatName: string,
  members: string[]
) {
  return httpV2.delete<{
    ok: boolean;
    results: string[];
    details: Array<{ xmppUsername: string; status: string; code?: string }>;
  }>(`/apps/${encodeURIComponent(appId)}/chats/users-access`, {
    data: { chatName, members },
  });
}

export const sendHSFormData = async (
  appId: string,
  formId: string,
  hubspotData: any
) => {
  await fetch(
    `https://api.hsforms.com/submissions/v3/integration/submit/${appId}/${formId}`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(hubspotData),
    }
  );
};


// A site-crawl POST answers 409 SITE_SOURCE_ALREADY_INDEXED when the URL is
// already in the app's Web Index instead of adding a second row for the same
// page. Returns the URL to show in the "crawl it again?" prompt (the stored
// spelling, which can differ from what was typed), or null for any other error.
export function alreadyIndexedUrl(error: unknown, fallbackUrl: string): string | null {
  const res = (error as {
    response?: { status?: number; data?: { code?: string; details?: { existingUrl?: string } } };
  })?.response;
  if (res?.status !== 409 || res?.data?.code !== 'SITE_SOURCE_ALREADY_INDEXED') return null;
  return res.data?.details?.existingUrl || fallbackUrl;
}

export function setSourcesSiteFiles(appId: string, files: File[]) {
  const formData = new FormData();
  files.forEach((file) => {
    formData.append('files', file);
  });
  
  return http.post(`/sources/docs/${appId}`, formData, {
    headers: {
      'Content-Type': 'multipart/form-data',
    },
  });
}

export function setSourcesSiteFilesDelete(appId: string, fileId: string) {  
  return http.delete(`/sources/docs/${appId}/${fileId}`, {
    headers: {
      'Content-Type': 'multipart/form-data',
    },
  });
}

// ---------------------------------------------------------------------------
// Phase 1 (Agents): Agents and BotInstances HTTP wrappers.
// All endpoints live under /v2 so the user JWT auth path applies automatically.
// ---------------------------------------------------------------------------

export function httpListAgents(params?: { visibility?: 'public' | 'mine' | 'all'; appId?: string; limit?: number; offset?: number }) {
  return httpV2.get('/agents', { params });
}

export function httpGetAgent(idOrAddress: string) {
  return httpV2.get(`/agents/${encodeURIComponent(idOrAddress)}`);
}

export function httpCreateAgent(body: any) {
  return httpV2.post('/agents', body);
}

export function httpUpdateAgent(idOrAddress: string, body: any) {
  return httpV2.put(`/agents/${encodeURIComponent(idOrAddress)}`, body);
}

export type FlowsValidationError = { path: string; message: string; line?: number };

// The Map tab's data: what the API's flowMap.js derives from the compiled
// flows. `reach` says how a conversation can get to a flow: the opening menu
// ('entry'), a trigger phrase, a button / goto from a reachable flow
// ('linked'), or only when the agent decides to start it ('intent').
export type FlowMapStep = {
  index: number;
  kind: 'say' | 'ask' | 'goto' | 'end';
  line?: number;
  when?: string;
  text?: string;
  id?: string;
  type?: string;
  required?: boolean;
  options?: string[];
  buttons?: { label: string; goto?: string; end?: boolean; missing?: boolean }[];
  goto?: string;
  missing?: boolean;
};
export type FlowMapFlow = {
  key: string;
  description: string;
  isStart: boolean;
  phrases: string[];
  reach: 'entry' | 'trigger' | 'linked' | 'intent';
  line?: number;
  steps: FlowMapStep[];
};
export type FlowMapEdge = {
  from: { flow: string; step: number; button?: number };
  to: string;
  via: 'button' | 'goto';
  label?: string;
  missing?: boolean;
};
export type FlowMapWarning = { code: string; message: string; flow?: string; step?: number };
export type FlowMapData = {
  partial: boolean;
  entry: string | null;
  flows: FlowMapFlow[];
  edges: FlowMapEdge[];
  warnings: FlowMapWarning[];
};

// Dry-run the flows compiler (no save). 200 either way; `ok` says whether the
// script compiled and `errors` carries line-numbered problems otherwise. `map`
// is the diagram data: null when nothing is readable (empty script, YAML
// syntax error), `partial` when the script has errors.
export function httpValidateAgentFlows(flowsYaml: string) {
  return httpV2.post<{ ok: boolean; flowKeys?: string[]; errors?: FlowsValidationError[]; map?: FlowMapData | null }>(
    '/agents/flows/validate',
    { flowsYaml },
  );
}

export type FlowsGenerateResult = { ok: boolean; flowsYaml: string; flowKeys: string[]; warnings: string[]; map?: FlowMapData | null; attempts?: number };

// "Generate with AI": a script that already compiled server side (nothing is
// saved). 422 FLOWS_GENERATION_INVALID carries the compiler errors in `details`
// when the model could not get it right.
export function httpGenerateAgentFlows(
  body: { description: string; agentId?: string; currentYaml?: string; language?: string },
  signal?: AbortSignal,
) {
  return httpV2.post<FlowsGenerateResult>('/agents/flows/generate', body, { signal, timeout: 540000 });
}

export type FlowSimButton = { label: string; value: string };
export type FlowSimMessage =
  | { kind: 'bot'; text: string; buttons: FlowSimButton[] }
  | { kind: 'llm'; reason: 'free' | 'aside' | 'handoff'; label?: string };
export type FlowSimState = { flowKey: string; stepIndex: number; slots: Record<string, string>; retries: number; reask: boolean };
export type FlowSimResult = {
  ok: boolean;
  messages: FlowSimMessage[];
  buttons: FlowSimButton[];
  state: FlowSimState | null;
  ended: boolean;
  outcome: 'opened' | 'consumed' | 'none' | 'aside' | 'handoff' | 'started' | 'noop';
};

// One turn of the "Try flow" simulator: stateless, no LLM, nothing stored. Send
// back the `state` of the previous result; omit `input` to open the conversation.
export function httpSimulateAgentFlows(body: { flowsYaml: string; state?: FlowSimState | null; input?: string; startFlow?: string }) {
  return httpV2.post<FlowSimResult>('/agents/flows/simulate', body);
}

// Flow submissions: completed flow runs (answers), the pull/push side and the webhook.
export type FlowSubmissionAnswer = { id: string; question: string; type: string; value: string };
export type FlowSubmissionDelivery = {
  status: 'none' | 'pending' | 'delivered' | 'failed';
  attempts: number;
  deliveredAt: string | null;
  lastAttemptAt: string | null;
  lastStatus: number | null;
  lastError: string;
};
export type FlowSubmission = {
  id: string;
  flow: string;
  room: string;
  completedAt: string | null;
  answers: FlowSubmissionAnswer[];
  data: Record<string, string>;
  delivery: FlowSubmissionDelivery;
};
export type FlowSubmissionsQuery = { flow?: string; delivery?: string; q?: string; since?: string; limit?: number; offset?: number };
export type FlowWebhook = { enabled: boolean; url: string; hasSecret: boolean; retentionDays: number };

const agentPath = (idOrAddress: string) => `/agents/${encodeURIComponent(idOrAddress)}`;

export function httpListFlowSubmissions(idOrAddress: string, params: FlowSubmissionsQuery = {}) {
  return httpV2.get<{ ok: boolean; total: number; items: FlowSubmission[] }>(`${agentPath(idOrAddress)}/flow-submissions`, { params });
}
export function httpExportFlowSubmissionsCsv(idOrAddress: string, params: FlowSubmissionsQuery = {}) {
  return httpV2.get(`${agentPath(idOrAddress)}/flow-submissions.csv`, { params, responseType: 'blob' });
}
export function httpDeleteFlowSubmission(idOrAddress: string, id: string) {
  return httpV2.delete(`${agentPath(idOrAddress)}/flow-submissions/${encodeURIComponent(id)}`);
}
export function httpPushFlowSubmissions(idOrAddress: string, body: { ids?: string[]; url?: string; flow?: string; since?: string }) {
  return httpV2.post<{ ok: boolean; matched: number; sent: number; failed: number; failures: { id: string; error: string }[] }>(
    `${agentPath(idOrAddress)}/flow-submissions/push`,
    body
  );
}
export function httpGetFlowWebhook(idOrAddress: string) {
  return httpV2.get<{ ok: boolean; webhook: FlowWebhook }>(`${agentPath(idOrAddress)}/flow-webhook`);
}
export function httpPutFlowWebhook(idOrAddress: string, body: { enabled?: boolean; url?: string; rotateSecret?: boolean; retentionDays?: number }) {
  return httpV2.put<{ ok: boolean; webhook: FlowWebhook; secret?: string }>(`${agentPath(idOrAddress)}/flow-webhook`, body);
}
export function httpTestFlowWebhook(idOrAddress: string) {
  return httpV2.post<{ ok: boolean; status: number | null; error: string }>(`${agentPath(idOrAddress)}/flow-webhook/test`, {});
}

export function httpDeleteAgent(idOrAddress: string) {
  return httpV2.delete(`/agents/${encodeURIComponent(idOrAddress)}`);
}

export function httpCloneAgent(idOrAddress: string, body?: any) {
  return httpV2.post(`/agents/${encodeURIComponent(idOrAddress)}/clone`, body || {});
}

export function httpSetAgentVisibility(idOrAddress: string, visibility: 'private' | 'unlisted' | 'public') {
  return httpV2.post(`/agents/${encodeURIComponent(idOrAddress)}/visibility`, { visibility });
}

export type AgentTransferResult = {
  ok: boolean;
  changed: boolean;
  agent: ModelAgent;
  from: { appId: string | null; ownerId: string };
  runsInOtherApps: string[];
};

// The caller's own ACL rows, one per App they have any access to.
export function httpGetMyAcls() {
  return http.get<{ result: Array<{ appId: string; application?: { appSettings?: { update?: boolean } } }> }>('/users/acl');
}

export function httpTransferAgent(idOrAddress: string, body: { appId: string; ownerId?: string }) {
  return httpV2.post<AgentTransferResult>(`/agents/${encodeURIComponent(idOrAddress)}/transfer`, body);
}

export function httpUpdateAgentSoul(idOrAddress: string, body: { soulMd?: string; append?: string }) {
  return httpV2.post(`/agents/${encodeURIComponent(idOrAddress)}/soul`, body);
}

export type AgentKnowledgeHealth = {
  pages: number;
  docs: number;
  chunks: number | null;
  missing: { pages: number; docs: number; examples: string[] };
  lastIndexedAt: string | null;
  indexAvailable: boolean;
  // A rebuild is running: pages fill in as it goes.
  rebuilding?: boolean;
};

export function httpGetAgentKnowledge(idOrAddress: string) {
  return httpV2.get<AgentKnowledgeHealth & { ok: boolean }>(`/agents/${encodeURIComponent(idOrAddress)}/knowledge`);
}

export function httpRebuildAgentKnowledge(idOrAddress: string, onlyMissing = true) {
  return httpV2.post<{ ok: boolean; pages: number; docs: number }>(`/agents/${encodeURIComponent(idOrAddress)}/knowledge/rebuild`, { onlyMissing });
}

// Product catalogue: store products the agent quotes prices, stock and links
// from (its search_products tool), and the store feeds that fill it.
export type AgentProduct = {
  _id: string;
  source: string;
  externalId: string;
  name: string;
  brand?: string;
  model?: string;
  sku?: string;
  category?: string;
  price: number | null;
  oldPrice: number | null;
  currency?: string;
  available: boolean;
  url?: string;
  imageUrl?: string;
  attributes?: { name: string; value: string }[];
  removedAt: string | null;
  updatedAt?: string;
};

export type ProductImportResult = {
  received: number;
  created: number;
  updated: number;
  unchanged: number;
  removed: number;
  rejected: number;
};

export type ProductCatalogSource = {
  source: string;
  status: 'running' | 'ok' | 'error';
  lastImportAt: string | null;
  itemCount: number;
  lastResult: ProductImportResult;
  rejectedRows: { row: number | null; externalId: string; error: string }[];
  lastError: string;
};

export type ProductFeedKind = 'woocommerce' | 'google-merchant';

export type ProductFeed = {
  id: string;
  kind: ProductFeedKind;
  url: string;
  keyHint: string;
  currency: string;
  enabled: boolean;
  refreshHours: number;
  source: string;
  status: 'pending' | 'running' | 'ok' | 'error';
  running: boolean;
  nextRunAt: string | null;
  lastRunAt: string | null;
  lastSuccessAt: string | null;
  lastError: string;
  lastErrorCode: string;
  lastRun: { products: number; pages: number; ms: number } | null;
  // Changes applied between refreshes; 0 minutes = off.
  incrementalMinutes: number;
  nextIncrementalAt: string | null;
  syncedThrough: string | null;
  lastIncremental: { at: string; changed: number; removed: number; ms: number; error: string; errorCode: string } | null;
};

export function httpListAgentProducts(
  idOrAddress: string,
  params: { q?: string; source?: string; includeRemoved?: boolean; limit?: number; offset?: number } = {},
) {
  return httpV2.get<{ ok: boolean; total: number; items: AgentProduct[] }>(`${agentPath(idOrAddress)}/products`, { params });
}

export function httpGetAgentProductsStatus(idOrAddress: string) {
  return httpV2.get<{ ok: boolean; total: number; sources: ProductCatalogSource[] }>(`${agentPath(idOrAddress)}/products/status`);
}

export function httpDeleteAgentProducts(idOrAddress: string, source?: string) {
  return httpV2.delete<{ ok: boolean; deleted: number }>(`${agentPath(idOrAddress)}/products`, { params: source ? { source } : {} });
}

export function httpListProductFeeds(idOrAddress: string) {
  return httpV2.get<{ ok: boolean; feeds: ProductFeed[] }>(`${agentPath(idOrAddress)}/product-feeds`);
}

export function httpCreateProductFeed(
  idOrAddress: string,
  body: { kind: ProductFeedKind; url: string; consumerKey?: string; consumerSecret?: string; refreshHours?: number; incrementalMinutes?: number },
) {
  return httpV2.post<{ ok: boolean; feed: ProductFeed; check: { products: number; currency: string } }>(`${agentPath(idOrAddress)}/product-feeds`, body);
}

export function httpUpdateProductFeed(
  idOrAddress: string,
  feedId: string,
  body: { url?: string; consumerKey?: string; consumerSecret?: string; refreshHours?: number; incrementalMinutes?: number; enabled?: boolean },
) {
  return httpV2.patch<{ ok: boolean; feed: ProductFeed }>(`${agentPath(idOrAddress)}/product-feeds/${encodeURIComponent(feedId)}`, body);
}

export function httpRunProductFeed(idOrAddress: string, feedId: string) {
  return httpV2.post<{ ok: boolean; feed: ProductFeed }>(`${agentPath(idOrAddress)}/product-feeds/${encodeURIComponent(feedId)}/run`);
}

export function httpDeleteProductFeed(idOrAddress: string, feedId: string, keepProducts = false) {
  return httpV2.delete<{ ok: boolean; productsDeleted: number }>(`${agentPath(idOrAddress)}/product-feeds/${encodeURIComponent(feedId)}`, {
    params: { keepProducts },
  });
}

// Agent quality: questions its knowledge did not answer (knowledge gaps) and
// test questions with the answer the owner expects (answer checks).
export type KnowledgeGapStatus = 'open' | 'dismissed' | 'resolved';
export type KnowledgeGap = {
  id: number;
  question: string;
  examples: string[];
  asked: number;
  coverage: 'no' | 'partly';
  status: KnowledgeGapStatus;
  firstAt: string;
  lastAt: string;
  statusAt: string | null;
  // The community topic it was asked in or answered by; who resolved it.
  communityUrl?: string | null;
  resolvedBy?: 'owner' | 'recheck' | 'community' | null;
};

export function httpListKnowledgeGaps(idOrAddress: string, status: KnowledgeGapStatus | 'all' = 'open') {
  // `limited`: on the Free plan where plans apply, only the most-asked few are
  // returned and the rest counted (upgrade prompt).
  return httpV2.get<{ ok: boolean; gaps: KnowledgeGap[]; counts: Record<KnowledgeGapStatus, number>; limited?: { visible: number; hidden: number; plan: string }; community?: { enabled: boolean; answering: boolean } }>(`${agentPath(idOrAddress)}/knowledge-gaps`, {
    params: { status },
  });
}

export function httpSetKnowledgeGapStatus(idOrAddress: string, gapId: number, status: KnowledgeGapStatus) {
  return httpV2.patch<{ ok: boolean }>(`${agentPath(idOrAddress)}/knowledge-gaps/${gapId}`, { status });
}

// Sends a gap to the App's community: published at once, or queued for review.
export function httpAskCommunity(idOrAddress: string, gapId: number) {
  return httpV2.post<{ ok: boolean; published: boolean; already?: boolean; url: string | null; queued: boolean; reason: string | null }>(`${agentPath(idOrAddress)}/knowledge-gaps/${gapId}/ask-community`, {});
}

export function httpRecheckKnowledgeGaps(idOrAddress: string) {
  return httpV2.post<{ ok: boolean; checked: number; resolved: number }>(`${agentPath(idOrAddress)}/knowledge-gaps/recheck`, {}, { timeout: 300000 });
}

export type AnswerCheckQuestion = { id?: string; question: string; expect: string };
export type AnswerCheckVerdict = 'pass' | 'partial' | 'fail' | 'error';
export type AnswerCheckResult = { id: string; question: string; expect: string; answer: string; verdict: AnswerCheckVerdict; reason: string; sources: string[] };
export type AnswerCheckRun = { id: number; trigger: 'manual' | 'nightly'; startedAt: string; finishedAt: string | null; total: number; passed: number; partial: number; model: string | null };
export type AnswerChecks = {
  ok: boolean;
  questions: (AnswerCheckQuestion & { id: string })[];
  nightly: boolean;
  runRequestedAt: string | null;
  lastRunAt: string | null;
  runs: AnswerCheckRun[];
  lastRun: (AnswerCheckRun & { results: AnswerCheckResult[] }) | null;
  limits: { questions: number; questionChars: number; expectChars: number };
};

export function httpGetAnswerChecks(idOrAddress: string) {
  return httpV2.get<AnswerChecks>(`${agentPath(idOrAddress)}/answer-checks`);
}

export function httpSaveAnswerChecks(idOrAddress: string, body: { questions: AnswerCheckQuestion[]; nightly: boolean }) {
  return httpV2.put<{ ok: boolean; questions: (AnswerCheckQuestion & { id: string })[] }>(`${agentPath(idOrAddress)}/answer-checks`, body);
}

export type AnswerCheckSuggestion = { question: string; expect: string; url: string | null; official: boolean };

// Answered community topics as ready-made checks (empty without a community).
export function httpAnswerCheckSuggestions(idOrAddress: string) {
  return httpV2.get<{ ok: boolean; community: boolean; items: AnswerCheckSuggestion[] }>(`${agentPath(idOrAddress)}/answer-checks/suggestions`);
}

export function httpRunAnswerChecks(idOrAddress: string) {
  return httpV2.post<{ ok: boolean; result: 'queued' | 'already' }>(`${agentPath(idOrAddress)}/answer-checks/run`, {});
}

export type AgentTryTurn = { role: 'user' | 'assistant'; content: string };

// One turn of the Agent Settings "Try it" chat. Nothing is stored.
export function httpTryAgent(idOrAddress: string, text: string, history: AgentTryTurn[]) {
  return httpV2.post<{ ok: boolean; reply: string; sources: string[]; ragDocsUsed: number; model: string | null }>(
    `/agents/${encodeURIComponent(idOrAddress)}/try`,
    { text, history },
  );
}

export type AgentMyChat = {
  chatJid: string;
  chatName: string;
  created: boolean;
  agent: { id: string; displayName?: string; avatarUrl?: string };
};

export function httpOpenMyAgentChat(idOrAddress: string) {
  return httpV2.post<AgentMyChat>(`/agents/${encodeURIComponent(idOrAddress)}/my-chat`, {});
}

export function httpInviteAgentToChat(idOrAddress: string, body: { appId?: string; chatId?: string; chatJid?: string }) {
  return httpV2.post(`/agents/${encodeURIComponent(idOrAddress)}/invite-to-chat`, body);
}

export function httpListBotInstances(params?: { appId?: string; agentId?: string; chatJid?: string }) {
  return httpV2.get('/bot-instances', { params });
}

// A website widget creates its visitor rooms itself, so connecting its agent
// needs only the App's BotInstance, not an invite to an existing room.
export function httpPrepareWidgetAgent(appId: string, agentId: string) {
  return httpV2.post(`/apps/${encodeURIComponent(appId)}/agents/${encodeURIComponent(agentId)}/widget-instance`);
}

// Remove a BotInstance from a single chat (does NOT stop the bot or destroy the
// instance). Used by the admin Chats "remove bot from this room" button.
export function httpLeaveChatAgentBotInstance(idOrAddress: string, botInstanceId: string, chatJid: string) {
  return httpV2.post(`/agents/${encodeURIComponent(idOrAddress)}/bot-instances/${encodeURIComponent(botInstanceId)}/leave-chat`, { chatJid });
}

export function httpSetBotInstanceRoomResponseMode(
  botInstanceId: string,
  chatJid: string,
  responseMode: 'always' | 'mentioned' | 'smart' | 'probability' | ''
) {
  return httpV2.post(`/bot-instances/${encodeURIComponent(botInstanceId)}/status`, {
    roomResponseMode: { chatJid, responseMode },
  });
}

// Convenience: list every BotInstance of an Agent (across all Apps it has been deployed
// in), enriched with the App display name. Used by the global Agents UI's Chats Index tab.
export function httpListAgentBotInstances(idOrAddress: string) {
  return httpV2.get(`/agents/${encodeURIComponent(idOrAddress)}/bot-instances`);
}

// Diagnostics for one BotInstance: ai-service's in-memory state (online?, joined rooms,
// last error), persisted bot row, and the last few conversation rows. Used by the
// Chats Index tab's "Status" expand and chat history preview.
export function httpDiagAgentBotInstance(idOrAddress: string, botInstanceId: string) {
  return httpV2.get(`/agents/${encodeURIComponent(idOrAddress)}/bot-instances/${encodeURIComponent(botInstanceId)}/diag`);
}

// Send a test system-message into one specific room (when `roomJid` is provided) or
// every room a specific BotInstance is in (when omitted). Returns per-room success/
// failure so the UI can render a quick confirmation.
export function httpTestMessageAgentBotInstance(idOrAddress: string, botInstanceId: string, text?: string, roomJid?: string) {
  return httpV2.post(`/agents/${encodeURIComponent(idOrAddress)}/bot-instances/${encodeURIComponent(botInstanceId)}/test-message`, { text, roomJid });
}

// List indexed Web Index sources for an App. Returns rows with { id, originUrl, url, mdByteSize, tags }
// plus a { total, limit, offset, hasMore } pagination block.
// Used by the agent's Web Index tab to show the URL list (not just total bytes).
// Pagination is opt-in server-side: without `limit` the backend returns every row,
// which is what the legacy AI Widget LinksTable still relies on.
//
// `agentId` narrows the list to one agent's rows. Omitting it lists the whole
// app, which is what the legacy LinksTable wants — it has no agent to scope to.
export function httpListSiteSourcesV2(appId?: string, params?: { limit?: number; offset?: number; agentId?: string; search?: string }) {
  const config = params ? { params } : undefined;
  if (appId) return httpV2.get(`/apps/${appId}/sources/site-crawl`, config);
  return httpV2.get('/sources/site-crawl', config);
}

// NB: despite the name, the backend expects an array of SiteSource document
// _ids (24-hex ObjectIds), not URL strings. Joi rejects URL strings with a
// 422 VALIDATION_ERROR, which is why an earlier 'pass row.url' call from
// AgentPanels silently failed. Use the row.id from listSiteSources.
// Single Web Index row including `md`. The list endpoint omits the markdown to
// keep a page of rows small, so this is the only way to read back what a crawl
// actually stored for one URL.
export function httpGetSiteSourceV2(appId: string, sourceId: string) {
  return httpV2.get(`/apps/${appId}/sources/site-crawl/${sourceId}`);
}

// Accepts one id or many: the endpoint deletes the whole batch in a single
// call and answers with a { summary, details } breakdown, so a bulk removal
// does not need to be fanned out into one request per row.
export function httpDeleteSiteSourceV2Url(appId: string, siteSourceIds: string | string[]) {
  const ids = Array.isArray(siteSourceIds) ? siteSourceIds : [siteSourceIds];
  return httpV2.delete(`/apps/${appId}/sources/site-crawl-v2/url`, { data: { ids } });
}

// The App's website widget appearance: the embed's data-* attributes the
// operator set in the AI Widget tab (non-defaults only).
export function httpGetWidgetAppearance(appId: string) {
  return httpV2.get<{ ok: boolean; appearance: Record<string, string> }>(`/apps/${appId}/widget/appearance`);
}

export function httpSaveWidgetAppearance(appId: string, appearance: Record<string, string>) {
  return httpV2.put<{ ok: boolean; appearance: Record<string, string> }>(`/apps/${appId}/widget/appearance`, { appearance });
}

// The App's chat component config: a flat record of dotted IConfig paths the
// operator set in the Chat component tab (non-defaults only). The public read
// is what the web chat applies at load; options the license no longer covers
// are left out of it.
// `version` identifies the stored state (the save time in ms, '0' = never saved)
// and changes on every real change; `updatedAt` is the same moment as an ISO date.
export interface ChatComponentConfigResponse {
  ok: boolean;
  config: Record<string, string | boolean>;
  version?: string;
  updatedAt?: string | null;
}

export function httpGetChatComponentConfig(appId: string) {
  return httpV2.get<ChatComponentConfigResponse>(`/apps/${appId}/chat-component/config`);
}

export function httpSaveChatComponentConfig(appId: string, config: Record<string, string | boolean>) {
  return httpV2.put<ChatComponentConfigResponse>(`/apps/${appId}/chat-component/config`, { config });
}

// `version` is only a cache key: the public read is cached for 30 s, so a client
// that was told about a newer state asks with `v=<version>` to get past it.
export function httpGetPublicChatComponentConfig(appId: string, version?: string) {
  return httpV2.get<ChatComponentConfigResponse>('/chat-component/config', {
    params: version ? { appId, v: version } : { appId },
  });
}

// Queues a re-crawl of one already-indexed row. Answers { status: 'queued', jobId }
// the same way a fresh crawl does - the stored copy is overwritten later, when the
// crawler calls back, so the row's size and updatedAt only move then.
export function httpReindexSiteSourceV2(appId: string, urlId: string) {
  return httpV2.post(`/apps/${appId}/sources/site-crawl-reindex`, { urlId });
}

// Status of a queued crawl or reindex: { status, kind, url, savedPages, totalBytes,
// truncated, error, startedAt, finishedAt }.
//
// The live view of a crawl comes from XMPP events (useSiteCrawlEvents), but
// those are unacknowledged and unreplayable - a client that reloaded or briefly
// lost the socket never learns the crawl ended. This is the reconcilable copy of
// the same state; poll it for any job the UI still believes is running.
// "Try it on your site" demo links (backend modules/tryDemo).
export interface TryDemo {
  id: string;
  appId: string;
  site: string;
  url: string;
  link: string;
  source: 'try' | 'install';
  createdAt: string;
  expiresAt: string;
  endedAt: string | null;
  active: boolean;
  frameable: boolean | null;
  screenshotUrl: string;
  views: number;
  questions?: number;
}
export interface TryDemoView {
  demoId: string;
  appId: string;
  site: string;
  url: string;
  frameable: boolean | null;
  screenshotUrl: string;
  pending: boolean;
  expiresAt: string;
}
// The owner's "Try on Website" tab: the App's website and how it is shown
// (the same frame decision and picture as share links). `check`: only
// whether there is a website with indexed pages, nothing prepared.
export interface TryPreview {
  available: boolean;
  appId: string;
  site?: string;
  homeUrl?: string;
  url?: string;
  frameable?: boolean | null;
  screenshotUrl?: string;
  pending?: boolean;
}
export function httpTryPreview(appId: string, opts: { page?: string; check?: boolean } = {}) {
  return httpV2.get<TryPreview>(`/try/preview/${encodeURIComponent(appId)}`, {
    params: { ...(opts.page ? { page: opts.page } : {}), ...(opts.check ? { check: '1' } : {}) },
  });
}
// The public demo page: no session, no refresh or logout on errors.
const httpPublicV2 = axios.create({ baseURL: getBaseURL(env.VITE_API_V2, '/v2') });
export function httpTryView(site: string, token: string, count = true) {
  return httpPublicV2.post<TryDemoView>('/try/view', { site, token, count });
}
export function httpTryPrepare(site: string) {
  return httpV2.post<{ ok: boolean; site: string; url: string; existing: TryDemo | null; maxPages?: number }>('/try/prepare', { site });
}
export function httpTryCreate(body: { appId: string; site: string; source?: 'try' | 'install' }) {
  return httpV2.post<{ ok: boolean; reused: boolean; demo: TryDemo }>('/try/demos', body);
}
export function httpTryList(appId?: string) {
  return httpV2.get<{ ok: boolean; items: TryDemo[] }>('/try/demos', appId ? { params: { appId } } : undefined);
}
export function httpTryExtend(id: string) {
  return httpV2.post<{ ok: boolean; demo: TryDemo }>(`/try/demos/${encodeURIComponent(id)}/extend`);
}
export function httpTryEnd(id: string) {
  return httpV2.post<{ ok: boolean; demo: TryDemo }>(`/try/demos/${encodeURIComponent(id)}/end`);
}

export function httpGetSiteCrawlJob(appId: string, jobId: string) {
  return httpV2.get(`/apps/${appId}/sources/site-crawl-jobs/${jobId}`);
}

// Stop a running crawl. Pages already indexed stay; the terminal
// `site_crawl_cancelled` event (or the job row) reports the end.
export function httpCancelSiteCrawlJob(appId: string, jobId: string) {
  return httpV2.post(`/apps/${appId}/sources/site-crawl-jobs/${jobId}/cancel`);
}

// A crawled site the Web Index keeps up to date: one per crawl start URL, re-run
// on its schedule (changed pages re-indexed, new ones added, gone ones removed).
export type SiteWatchSchedule = 'off' | 'daily' | 'weekly';
export interface SiteWatchRow {
  id: string;
  url: string;
  agentId: string | null;
  followLink: boolean;
  schedule: SiteWatchSchedule;
  nextRunAt: string | null;
  pausedReason: string | null;
  lastRunAt: string | null;
  lastFinishedAt: string | null;
  lastStatus: 'completed' | 'failed' | 'cancelled' | null;
  lastError: string | null;
  lastSkipReason: string | null;
  lastJobId: string | null;
  lastResult: { savedPages: number; addedPages: number; updatedPages: number; unchangedPages: number; removedPages: number } | null;
  excludedCount: number;
}

export function httpListSiteWatches(appId: string, agentId?: string) {
  return httpV2.get<{ result: SiteWatchRow[] }>(`/apps/${appId}/sources/site-watches`, agentId ? { params: { agentId } } : undefined);
}

export function httpUpdateSiteWatch(appId: string, watchId: string, schedule: SiteWatchSchedule) {
  return httpV2.patch<{ result: SiteWatchRow }>(`/apps/${appId}/sources/site-watches/${watchId}`, { schedule });
}

// Answers { status: 'queued', jobId } like a crawl; 409 SITE_REFRESH_IN_PROGRESS
// while a refresh of the site is already running.
// The App's Web Index refresh key, for a website's publish hook (WordPress
// plugin, CMS webhook). POST creates or replaces it and is the only response
// that carries the key itself.
export interface RefreshKeyInfo {
  exists: boolean;
  keyPrefix?: string;
  createdAt?: string | null;
  lastUsedAt?: string | null;
  key?: string;
}

export function httpGetRefreshKey(appId: string) {
  return httpV2.get<{ result: RefreshKeyInfo }>(`/apps/${appId}/sources/refresh-key`);
}

export function httpCreateRefreshKey(appId: string) {
  return httpV2.post<{ result: RefreshKeyInfo }>(`/apps/${appId}/sources/refresh-key`);
}

export function httpRevokeRefreshKey(appId: string) {
  return httpV2.delete<{ result: { revoked: boolean } }>(`/apps/${appId}/sources/refresh-key`);
}

// Where a website sends its publish hook: this install's API.
export function refreshHookUrl() {
  const base = new URL(String(httpV2.defaults.baseURL || '/v2'), window.location.origin).toString().replace(/\/+$/, '');
  return `${base}/sources/refresh-hook`;
}

export function httpRefreshSiteWatch(appId: string, watchId: string) {
  return httpV2.post<{ status: string; jobId: string; url: string }>(`/apps/${appId}/sources/site-watches/${watchId}/refresh`);
}

export function httpGetBotInstance(id: string) {
  return httpV2.get(`/bot-instances/${id}`);
}

export function httpSetBotInstanceStatus(id: string, status: 'on' | 'off') {
  return httpV2.post(`/bot-instances/${id}/status`, { status });
}

// Per-Agent source ingestion. These reuse the same endpoints as the per-App calls but
// pass an explicit agentId so docs land in the agent's RAG namespace.
// `force` opts out of the already-indexed check: the URL is re-crawled and the
// stored copy overwritten. Without it a URL already present in the app's Web
// Index list comes back as 409 SITE_SOURCE_ALREADY_INDEXED instead of being
// silently added a second time.
export function httpAgentSiteCrawl(appId: string, agentId: string, url: string, followLink: boolean, force = false) {
  return httpV2.post(`/apps/${appId}/sources/site-crawl`, { url, followLink, agentId, force });
}

export function httpAgentDocsUpload(appId: string, agentId: string, files: File[]) {
  const formData = new FormData();
  // NB: multer in Express parses fields in order, and certain configurations
  // only populate req.body from fields that arrive BEFORE the file stream.
  // Append agentId first so the backend's docsUpload controller can read it.
  formData.append('agentId', agentId);
  files.forEach((file) => { formData.append('files', file); });
  return httpV2.post(`/apps/${appId}/sources/docs`, formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
}

// List uploaded doc sources for an App (ordered by createdAt, newest first
// per the repo). Used by the Agents > Knowledge panel to confirm uploads
// landed and to surface a delete affordance.
// `agentId` narrows the list to one agent's uploads, the same way
// httpListSiteSourcesV2 does for crawled pages.
export function httpListDocSourcesV2(appId: string, agentId?: string) {
  return httpV2.get(`/apps/${appId}/sources/docs`, agentId ? { params: { agentId } } : undefined);
}

export function httpDeleteDocSourceV2(appId: string, docId: string) {
  return httpV2.delete(`/apps/${appId}/sources/docs/${docId}`);
}

// Tenant-Owner gateway session (Option A): provision-or-fetch the per-app
// shadow user the calling admin uses to drive the chat-component against
// `appId`. Idempotent server-side: repeated calls return the same owner row
// but always re-mint a fresh chat-token (so the frontend can call this on
// switch and on token expiry without bookkeeping).
export function httpGetOwnerSession(appId: string) {
  return httpV2.post(`/apps/${appId}/owner-session`, {});
}

// ---------------------------------------------------------------------------
// Soft-delete (archive/restore) + hard-delete (cascade purge) + export/import
// ---------------------------------------------------------------------------
// Apps:

// List apps with the new lifecycle filters. Defaults to active apps.
//   status='archived' -> Restore screen
//   includeArchived=true -> All apps
export function httpGetAppsWithStatus(opts: {
  limit?: number;
  offset?: number;
  order?: 'asc' | 'desc';
  orderBy?: OrderByType;
  includeArchived?: boolean;
  status?: 'archived';
  // Case-insensitive substring match on the app name / domain name.
  search?: string;
}) {
  const params = new URLSearchParams();
  if (opts.limit !== undefined) params.set('limit', String(opts.limit));
  if (opts.offset !== undefined) params.set('offset', String(opts.offset));
  if (opts.order) params.set('order', opts.order);
  if (opts.orderBy) params.set('orderBy', opts.orderBy);
  if (opts.includeArchived) params.set('includeArchived', 'true');
  if (opts.status) params.set('status', opts.status);
  const search = opts.search?.trim();
  if (search) params.set('search', search);
  return http.get(`/apps?${params.toString()}`);
}

// Archive (soft-delete) an app. Hits the v1 admin endpoint (default mode=soft).
export function httpArchiveApp(appId: string, reason?: string) {
  const qs = reason ? `?reason=${encodeURIComponent(reason)}` : '';
  return http.delete(`/apps/${appId}${qs}`);
}

// Hard-delete: enqueue a cascade purge job. Returns 202 with jobId.
export function httpHardDeleteApp(appId: string, reason?: string) {
  const params = new URLSearchParams({ mode: 'hard' });
  if (reason) params.set('reason', reason);
  return http.delete(`/apps/${appId}?${params.toString()}`);
}

// Restore (un-archive) an app.
export function httpRestoreApp(appId: string) {
  return http.post(`/apps/${appId}/restore`, {});
}

// Poll a purge job started by httpHardDeleteApp.
export function httpGetPurgeAppJob(jobId: string) {
  return httpV2.get(`/apps/purge-jobs/${encodeURIComponent(jobId)}`);
}

// Export an App bundle. Returns a Blob the caller can save.
// `format='zip'` returns application/zip; default is JSON.
export function httpExportApp(appId: string, opts: { format?: 'json' | 'zip'; include?: string } = {}) {
  const params = new URLSearchParams();
  if (opts.format) params.set('format', opts.format);
  if (opts.include) params.set('include', opts.include);
  return httpV2.get(`/apps/${appId}/export?${params.toString()}`, { responseType: 'blob' });
}

// Import an App from a bundle. Accepts a File (JSON or zip) or a parsed
// JSON object. Server creates a new App under the calling tenant.
export function httpImportApp(input: File | object, domainNameOverride?: string) {
  if (input instanceof File) {
    const fd = new FormData();
    fd.append('bundle', input);
    if (domainNameOverride) fd.append('domainNameOverride', domainNameOverride);
    return httpV2.post('/apps/import', fd, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
  }
  const url = domainNameOverride
    ? `/apps/import?domainNameOverride=${encodeURIComponent(domainNameOverride)}`
    : '/apps/import';
  return httpV2.post(url, input);
}

// Users: archive / restore / hard-delete.
// The v1 batch endpoints already default to soft-archive in the new backend;
// pass mode=hard to opt into the cascade purge.
export function httpArchiveUsers(appId: string, usersIdList: string[], reason?: string) {
  const qs = reason ? `?reason=${encodeURIComponent(reason)}` : '';
  return http.post(`/users/delete-many-with-app-id/${appId}${qs}`, { usersIdList });
}

export function httpHardDeleteUsers(appId: string, usersIdList: string[], reason?: string) {
  const params = new URLSearchParams({ mode: 'hard' });
  if (reason) params.set('reason', reason);
  return http.post(`/users/delete-many-with-app-id/${appId}?${params.toString()}`, { usersIdList });
}

export function httpRestoreUser(appId: string, userId: string) {
  return httpV2.post(`/apps/${appId}/users/${userId}/restore`, {});
}

// Users: suspend / unsuspend. Distinct from archive: a suspended account keeps
// its data and stays in the normal list (with a badge); login and every API
// call are refused with 403 USER_SUSPENDED until it is lifted.
export function httpSuspendUser(appId: string, userId: string, body: SuspendUserBody) {
  return httpV2.post<SuspensionResponse>(
    `/apps/${encodeURIComponent(appId)}/users/${encodeURIComponent(userId)}/suspend`,
    body
  );
}

export function httpUnsuspendUser(appId: string, userId: string, scope?: SuspensionScope) {
  return httpV2.post<SuspensionResponse>(
    `/apps/${encodeURIComponent(appId)}/users/${encodeURIComponent(userId)}/unsuspend`,
    scope ? { scope } : {}
  );
}

// Bulk (1..200 users). Per-user failures come back in results with
// status 'error', not as a failed request.
export function httpSuspendUsers(appId: string, userIds: string[], body: SuspendUserBody) {
  return httpV2.post<SuspensionResponse>(`/apps/${encodeURIComponent(appId)}/users/suspend`, {
    ...body,
    userIds,
  });
}

// Trust & Safety (docs/TRUST_AND_SAFETY.md). Policy of an App (install and
// App values for admins), the own declared age, the admin age reset, and the
// moderation queue.
export function httpGetAppTrustSafety(appId: string) {
  return httpV2.get<AppTrustSafetyInfo>(`/apps/${encodeURIComponent(appId)}/trust-safety`);
}

export function httpGetMyAge() {
  return httpV2.get<MyAge>('/users/me/age');
}

// `dateOfBirth` is YYYY-MM-DD; only the birth year is stored. 409 AGE_LOCKED
// when a user who declared under 18 tries to declare 18+.
export function httpSetMyAge(dateOfBirth: string) {
  return httpV2.put<MyAge>('/users/me/age', { dateOfBirth });
}

export function httpResetUserAge(appId: string, userId: string) {
  return httpV2.delete(`/apps/${encodeURIComponent(appId)}/users/${encodeURIComponent(userId)}/age`);
}

export interface ModerationItemsQuery {
  status?: string;
  kind?: string;
  category?: string;
  limit?: number;
  offset?: number;
}

export function httpGetModerationItems(appId: string, query: ModerationItemsQuery = {}) {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) {
    if (v !== undefined && v !== null && v !== '') params.set(k, String(v));
  }
  const qs = params.toString();
  return httpV2.get<ModerationItemsResponse>(
    `/apps/${encodeURIComponent(appId)}/moderation/items${qs ? `?${qs}` : ''}`
  );
}

export function httpModerationItemAction(appId: string, itemId: string, action: ModerationAction) {
  return httpV2.post<{ ok?: boolean; item?: ModerationItem }>(
    `/apps/${encodeURIComponent(appId)}/moderation/items/${encodeURIComponent(itemId)}/action`,
    { action }
  );
}

// Evidence review (superadmins with write access, docs/TRUST_AND_SAFETY.md
// section 11). Every call is written to the audit log by the API. Media and
// the export need the Authorization header, so they come back as blobs that
// the page turns into object URLs or a saved file.
export function httpGetEvidenceCases(queryString: string) {
  return httpV2.get<EvidenceCasesResponse>(`/admin/evidence/cases${queryString ? `?${queryString}` : ''}`);
}

export function httpGetEvidenceCase(caseId: string) {
  return httpV2.get<EvidenceCase>(`/admin/evidence/cases/${encodeURIComponent(caseId)}`);
}

export function httpEvidenceCaseAction(caseId: string, body: EvidenceCaseAction) {
  return httpV2.post<{ ok?: boolean; case?: EvidenceCase }>(
    `/admin/evidence/cases/${encodeURIComponent(caseId)}/action`,
    body
  );
}

export function httpGetEvidenceMedia(evidenceId: string, preview = false) {
  return httpV2.get<Blob>(`/admin/evidence/${encodeURIComponent(evidenceId)}/media${preview ? '?preview=1' : ''}`, {
    responseType: 'blob',
    timeout: 120000,
  });
}

export function httpExportEvidenceCase(caseId: string, includeMedia: boolean) {
  return httpV2.get<Blob>(`/admin/evidence/cases/${encodeURIComponent(caseId)}/export?includeMedia=${includeMedia}`, {
    responseType: 'blob',
    // A case with media can be large; the default 30 s is too short.
    timeout: 10 * 60 * 1000,
  });
}

// Quarantine bulk actions (1..200 cases); per-case failures come back in
// `results`, one audit row per case.
export function httpEvidenceBulkAction(body: EvidenceBulkBody) {
  return httpV2.post<EvidenceBulkResponse>('/admin/evidence/cases/bulk-action', body);
}

// T&S hub (superadmins with write access, docs/TRUST_AND_SAFETY.md section
// 13). Item actions, unsuspend and blocked domain edits use the per-App
// endpoints above.
export function httpGetTsOverview() {
  return httpV2.get<TsOverview>('/admin/trust-safety/overview');
}

export function httpGetTsModerationItems(queryString: string) {
  return httpV2.get<{ items: TsHubModerationItem[]; total?: number }>(
    `/admin/trust-safety/moderation-items${queryString ? `?${queryString}` : ''}`
  );
}

export function httpGetTsSuspendedUsers(queryString: string) {
  return httpV2.get<TsSuspendedUsersResponse>(`/admin/trust-safety/suspended-users${queryString ? `?${queryString}` : ''}`);
}

export function httpGetTsRules() {
  return httpV2.get<TsRulesResponse>('/admin/trust-safety/rules');
}

export function httpCreateTsRule(body: Partial<TsRule>) {
  return httpV2.post<TsRule | { rule: TsRule }>('/admin/trust-safety/rules', body);
}

export function httpUpdateTsRule(id: string, body: Partial<TsRule>) {
  return httpV2.put<TsRule | { rule: TsRule }>(`/admin/trust-safety/rules/${encodeURIComponent(id)}`, body);
}

export function httpDeleteTsRule(id: string) {
  return httpV2.delete(`/admin/trust-safety/rules/${encodeURIComponent(id)}`);
}

// `rule` = the draft of the dialog, tested alongside the saved rules (it
// replaces the saved rule with the same _id).
export function httpTestTsRules(text: string, rule?: Partial<TsRule> & { _id?: string }) {
  return httpV2.post<unknown>('/admin/trust-safety/rules/test', rule ? { text, rule } : { text });
}

export function httpGetTsBlockedDomains() {
  return httpV2.get<TsBlockedDomainsResponse>('/admin/trust-safety/blocked-domains');
}

// Sign-up IP blocks (section 15). Create answers with the item; posting an
// existing cidr + appId updates that row. Errors: INVALID_IP,
// IP_RANGE_TOO_WIDE, IP_BLOCK_LIMIT.
export function httpGetTsIpBlocks(queryString: string) {
  return httpV2.get<TsIpBlocksResponse>(`/admin/trust-safety/ip-blocks${queryString ? `?${queryString}` : ''}`);
}

export function httpCreateTsIpBlock(body: TsIpBlockBody) {
  return httpV2.post<TsIpBlock | { item: TsIpBlock }>('/admin/trust-safety/ip-blocks', body);
}

export function httpDeleteTsIpBlock(id: string) {
  return httpV2.delete(`/admin/trust-safety/ip-blocks/${encodeURIComponent(id)}`);
}

// The addresses an account was seen from, with other accounts on each.
export function httpGetTsUserIps(userId: string) {
  return httpV2.get<TsUserIpsResponse>(`/admin/trust-safety/users/${encodeURIComponent(userId)}/ips`);
}

// Agents: export / import.
export function httpExportAgent(idOrAddress: string, format: 'json' | 'zip' = 'json') {
  return httpV2.get(`/agents/${encodeURIComponent(idOrAddress)}/export?format=${format}`, { responseType: 'blob' });
}

export function httpImportAgent(input: File | object, ownerAppId?: string) {
  if (input instanceof File) {
    const fd = new FormData();
    fd.append('bundle', input);
    if (ownerAppId) fd.append('ownerAppId', ownerAppId);
    return httpV2.post('/agents/import', fd, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
  }
  const url = ownerAppId ? `/agents/import?ownerAppId=${encodeURIComponent(ownerAppId)}` : '/agents/import';
  return httpV2.post(url, input);
}

// Tiny helper for the hard-delete confirm modal: returns the total number
// of chat rooms in an app. We hit the v2 chats list endpoint with limit=1
// so the response is small but `total` reflects the full set.
export function httpGetAppChatRoomsCount(appId: string) {
  return httpV2.get(`/apps/${appId}/chats`, { params: { limit: 1, offset: 0 } });
}

// Browser helper: save a Blob as a file. Used by export buttons to trigger
// a download from the JSON/zip response without opening a new tab.
export function saveBlobAs(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// ---------------------------------------------------------------------------
// User API keys + OAuth grants (Account > AI assistants). Keys are long-lived
// user tokens for MCP clients / agents; the token value is returned once on
// create. Grants are OAuth connections made by hosted assistants (Claude,
// ChatGPT); the list endpoint may 404 on deployments without the OAuth
// server, callers hide the section in that case.
// ---------------------------------------------------------------------------
export interface UserApiKey {
  id: string;
  name: string;
  createdAt: string;
  expiresAt: string;
  // Null until the key authenticates its first request; then the time and
  // the caller (e.g. "mcp/26.9.3 cursor-vscode/1.2"). Absent on older APIs.
  lastUsedAt?: string | null;
  lastUsedBy?: string | null;
}

export interface UserApiKeyCreated extends UserApiKey {
  token: string;
}

export interface UserOauthGrant {
  id: string;
  clientName: string;
  scope?: string;
  createdAt: string;
  expiresAt?: string;
  lastUsedAt?: string | null;
  lastUsedBy?: string | null;
}

export function httpListUserApiKeys() {
  return httpV2.get<{ ok: boolean; data: { items: UserApiKey[] } }>('/users/me/api-keys');
}

export function httpCreateUserApiKey(body: { name?: string; ttlDays?: number }) {
  return httpV2.post<{ ok: boolean; data: UserApiKeyCreated }>('/users/me/api-keys', body);
}

export function httpRevokeUserApiKey(id: string) {
  return httpV2.delete<{ ok: boolean }>(`/users/me/api-keys/${encodeURIComponent(id)}`);
}

export function httpListUserOauthGrants() {
  return httpV2.get<{ ok: boolean; data: { items: UserOauthGrant[] } }>('/users/me/oauth-grants');
}

export function httpRevokeUserOauthGrant(id: string) {
  return httpV2.delete<{ ok: boolean }>(`/users/me/oauth-grants/${encodeURIComponent(id)}`);
}

// Optional email verification. Verifying is not required to use Ethora - it was
// deliberately made non-mandatory - but some assistant connectors (ChatGPT)
// only accept an account whose address is verified. Both calls may 404 on a
// deployment that predates the feature; callers hide the affordance instead of
// showing an error.
export interface UserMeV2 {
  _id?: string;
  email?: string;
  emailVerified?: boolean;
}

export interface UserEmailVerificationSent {
  sent: boolean;
  email?: string;
  alreadyVerified?: boolean;
}

export function httpGetUserMeV2() {
  return httpV2.get<{ ok: boolean; data: UserMeV2 }>('/users/me');
}

export function httpSendUserEmailVerification() {
  return httpV2.post<{ ok: boolean; data: UserEmailVerificationSent }>(
    '/users/me/email/verification'
  );
}

// App server (B2B) tokens: revocable x-custom-token credentials minted for an
// app the caller owns (backend: /v2/apps/:appId/server-tokens).
export interface AppServerToken {
  id: string;
  name: string;
  createdAt?: string;
  expiresAt?: string;
}

export interface AppServerTokenCreated extends AppServerToken {
  token: string;
}

export function httpListAppServerTokens(appId: string) {
  return httpV2.get<{ ok: boolean; data: { items: AppServerToken[] } }>(
    `/apps/${encodeURIComponent(appId)}/server-tokens`
  );
}

export function httpCreateAppServerToken(
  appId: string,
  body: { name?: string; ttlDays?: number }
) {
  return httpV2.post<{ ok: boolean; data: AppServerTokenCreated }>(
    `/apps/${encodeURIComponent(appId)}/server-tokens`,
    body
  );
}

export function httpRevokeAppServerToken(appId: string, id: string) {
  return httpV2.delete<{ ok: boolean }>(
    `/apps/${encodeURIComponent(appId)}/server-tokens/${encodeURIComponent(id)}`
  );
}

// App webhooks: events of an app's chats POSTed to the app's own endpoints
// (backend: /v2/apps/:appId/webhooks). The signing secret comes back only on
// create and on rotateSecret.
export interface AppWebhook {
  id: string;
  url: string;
  events: string[];
  description: string;
  enabled: boolean;
  disabledReason: string;
  hasSecret: boolean;
  consecutiveFailures: number;
  lastDeliveryAt: string | null;
  lastStatus: number | null;
  lastError: string;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface AppWebhookWithSecret extends AppWebhook {
  secret?: string;
}

const appWebhooksPath = (appId: string) => `/apps/${encodeURIComponent(appId)}/webhooks`;

export function httpListAppWebhooks(appId: string) {
  return httpV2.get<{ data: { items: AppWebhook[]; events: string[] } }>(appWebhooksPath(appId));
}

export function httpCreateAppWebhook(
  appId: string,
  body: { url: string; events: string[]; description?: string }
) {
  return httpV2.post<{ data: AppWebhookWithSecret }>(appWebhooksPath(appId), body);
}

export function httpUpdateAppWebhook(
  appId: string,
  id: string,
  body: { url?: string; events?: string[]; description?: string; enabled?: boolean; rotateSecret?: boolean }
) {
  return httpV2.patch<{ data: AppWebhookWithSecret }>(
    `${appWebhooksPath(appId)}/${encodeURIComponent(id)}`,
    body
  );
}

export function httpDeleteAppWebhook(appId: string, id: string) {
  return httpV2.delete<{ data: { id: string; deleted: boolean } }>(
    `${appWebhooksPath(appId)}/${encodeURIComponent(id)}`
  );
}

export function httpTestAppWebhook(appId: string, id: string) {
  return httpV2.post<{ data: { delivered: boolean; status: number | null; error: string } }>(
    `${appWebhooksPath(appId)}/${encodeURIComponent(id)}/test`,
    {}
  );
}

// --- Account > Security: own password + multi-factor authentication ---
// v2 endpoints; responses are flat `{ success, ...fields }`.

export interface MfaStatus {
  enabled: boolean;
  enabledAt: string | null;
  backupCodesRemaining: number;
  pendingEnrolment: boolean;
  hasPassword: boolean;
  // Whether "send me a reset link" can work on this install (outbound mail).
  passwordResetEmailAvailable?: boolean;
  // For password-less accounts: how they may prove identity to set one.
  setPasswordMethods?: Array<'reauth' | 'mfaCode'>;
}

export interface SetPasswordProof {
  mfaCode?: string;
  reauth?: { provider: 'google' | 'facebook' | 'apple'; idToken?: string; accessToken?: string; authToken?: string };
}

export interface MfaEnrolment {
  secret: string;
  otpauthUri: string;
  issuer: string;
  account: string;
  digits: number;
  period: number;
  expiresInSeconds: number;
}

export function httpChangePassword(currentPassword: string, newPassword: string) {
  return httpV2.post<{ success: boolean; sessionsRevoked: number }>('/users/me/password', {
    currentPassword,
    newPassword,
  });
}

// Change the own email (Account > Security). Proof of identity is the current
// password, or for accounts without one a fresh provider sign-in / MFA code.
export function httpChangeEmail(email: string, proof: SetPasswordProof & { currentPassword?: string }) {
  return httpV2.post<{ success: boolean; email: string; sessionsRevoked: number }>('/users/me/email', {
    email,
    ...proof,
  });
}

// Password-less account (social / wallet sign-up): set a first password after
// proving identity with a fresh provider sign-in or an MFA code.
export function httpSetInitialPassword(newPassword: string, proof: SetPasswordProof) {
  return httpV2.post<{ success: boolean; passwordSet: boolean; sessionsRevoked: number }>(
    '/users/me/password',
    { newPassword, ...proof }
  );
}

export function httpGetMfaStatus() {
  return httpV2.get<MfaStatus & { success: boolean }>('/users/me/mfa');
}

export function httpStartMfaEnrolment(password: string) {
  return httpV2.post<MfaEnrolment & { success: boolean }>('/users/me/mfa/totp', { password });
}

export function httpConfirmMfaEnrolment(code: string) {
  return httpV2.post<{ success: boolean; enabled: boolean; backupCodes: string[] }>(
    '/users/me/mfa/totp/confirm',
    { code }
  );
}

export function httpDisableMfa(password: string, code: string) {
  return httpV2.delete<{ success: boolean; enabled: boolean }>('/users/me/mfa/totp', {
    data: { password, code },
  });
}

export function httpRegenerateMfaBackupCodes(code: string) {
  return httpV2.post<{ success: boolean; backupCodes: string[] }>('/users/me/mfa/backup-codes', {
    code,
  });
}

// Second login step. Same response shape as login-with-email on success.
export function httpVerifyMfaLogin(mfaToken: string, code: string) {
  return httpV2.post('/users/login/mfa', { mfaToken, code });
}

// Trades a single-use handoff code (minted by ethora.com after signup, passed
// in the ethora_handoff cookie) for a session. Same response as login.
export function httpLoginHandoff(code: string) {
  return httpV2.post('/users/login/handoff', { code });
}

// Owner/admin recovery for a user of the managed app (lost device).
// Platform-wide access of a base-app user (superadmin flag, AI agents,
// network statistics). Superadmin callers only; base app only.
export interface PlatformAccess {
  userId: string;
  superadmin: boolean;
  agents: boolean;
  netStats: boolean;
}

export function httpGetPlatformAccess(appId: string, userId: string) {
  return httpV2.get<PlatformAccess>(`/apps/${encodeURIComponent(appId)}/users/${encodeURIComponent(userId)}/platform-access`);
}

export function httpSetPlatformAccess(appId: string, userId: string, changes: Partial<Omit<PlatformAccess, 'userId'>>) {
  return httpV2.patch<PlatformAccess & { changed: Partial<PlatformAccess> }>(
    `/apps/${encodeURIComponent(appId)}/users/${encodeURIComponent(userId)}/platform-access`,
    changes
  );
}

export function httpResetUserMfa(appId: string, userId: string) {
  return httpV2.delete<{ success: boolean; wasEnabled: boolean; sessionsRevoked: number }>(
    `/apps/${encodeURIComponent(appId)}/users/${encodeURIComponent(userId)}/mfa`
  );
}

// The latest weekly release notes (public RELEASE-NOTES.md, fetched and
// cached by the API). entries is empty when the install makes no outbound
// calls or the notes cannot be fetched.
export interface ReleaseNotesEntry { title: string; body: string }
export function httpGetReleaseNotes() {
  return httpV2.get<{ entries: ReleaseNotesEntry[]; url: string }>('/release-notes');
}

// Email reports of the signed-in account (backend modules/ownerDigest).
export interface OwnerDigestSettings {
  available: boolean;
  mailConfigured: boolean;
  enabled: boolean;
  email: string;
  emailVerified: boolean;
  settings: { daily: boolean; weekly: boolean; monthly: boolean; includeQuestions: boolean; timeZone: string };
  apps: { appId: string; name: string; completedEmail: boolean }[];
}
export type OwnerDigestUpdate = Partial<OwnerDigestSettings['settings']> & { completedApps?: Record<string, boolean> };
export function httpGetOwnerDigest() {
  return httpV2.get<OwnerDigestSettings>('/owner-digest/settings');
}
export function httpPutOwnerDigest(body: OwnerDigestUpdate) {
  return httpV2.put<OwnerDigestSettings>('/owner-digest/settings', body);
}
export function httpOwnerDigestTest() {
  return httpV2.post<{ sent: boolean; to: string }>('/owner-digest/test');
}
