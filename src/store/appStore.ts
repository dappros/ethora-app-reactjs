import { StateCreator } from 'zustand';
import {
  ModelAgent,
  ModelAiWidgetValues,
  ModelApp,
  ModelBotInstance,
  ModelCurrentUser,
  ModelOwnerSession,
  ModelState,
} from '../models';
import { applyUiLocale } from '../utils/dateLocale';
import type { UiLocale } from '../constants/languageOptionsConstants';
import {
  getCachedAvailableLanguages,
  getCachedTranslateLanguages,
  getPreferredUiLanguage,
  setCachedAvailableLanguages,
  setCachedTranslateLanguages,
  setPreferredUiLanguage,
} from '../utils/uiLanguage';
import {
  getPreferredUiTheme,
  setPreferredUiTheme,
  type UiTheme,
} from '../utils/uiTheme';

// localStorage key for the most-recently-selected Chats app context.
// Suffixed `-538` to match the existing `token-538` convention used
// elsewhere in this app, so all of our keys are easily greppable.
const CHAT_APP_ID_LS_KEY = 'chatAppId-538';

const initialUiLanguage = getPreferredUiLanguage();
applyUiLocale(initialUiLanguage);

function readPersistedChatAppId(): string | null {
  try {
    const v = localStorage.getItem(CHAT_APP_ID_LS_KEY);
    return v && v.length > 0 ? v : null;
  } catch {
    return null;
  }
}

function persistChatAppId(appId: string | null) {
  try {
    if (appId) {
      localStorage.setItem(CHAT_APP_ID_LS_KEY, appId);
    } else {
      localStorage.removeItem(CHAT_APP_ID_LS_KEY);
    }
  } catch {
    // private mode / quota exceeded - non-fatal, just lose persistence.
  }
}

type ImmerStateCreator<T> = StateCreator<
  T,
  [['zustand/immer', never], never],
  [],
  T
>;

export interface AppSliceInterface extends ModelState {
  doSetUser: (user: ModelCurrentUser) => void;
  doSetCurrentApp: (app: ModelApp) => void;
  doAddApp: (app: ModelApp) => void;
  doSetApp: (apps: ModelApp) => void;
  doSetApps: (apps: Array<ModelApp>) => void;
  doUpdateApp: (app: ModelApp) => void;
  // Partial update of the cached current user - only the keys you pass are
  // touched. See the implementation for why that matters.
  doUpdateUser: (userFieldsForUpdate: Partial<ModelCurrentUser>) => void;
  doClearState: () => void;
  doSetAiValues: (app: ModelAiWidgetValues) => void;
  // Phase 1 (Agents): in-memory agent + bot-instance lists for the AI Bots admin tab.
  doSetAgents: (agents: Array<ModelAgent>) => void;
  doUpsertAgent: (agent: ModelAgent) => void;
  doRemoveAgent: (id: string) => void;
  doSetBotInstances: (instances: Array<ModelBotInstance>) => void;
  doSelectAgent: (id: string | null) => void;
  // Tenant-Owner App Switcher (Option A). `doSetOwnerSession` is the
  // primary mutator, called by `actionSwitchChatApp` after the
  // `/v2/apps/:appId/owner-session` round-trip. Setting `null` reverts to
  // the base-app end-user identity (used on logout / "use my user" reset).
  doSetChatAppId: (appId: string | null) => void;
  doSetOwnerSession: (session: ModelOwnerSession | null) => void;
  doSetOwnedApps: (apps: Array<ModelApp>) => void;
  // App-wide UI language (see ModelState.uiLanguage). Persists to
  // localStorage via utils/uiLanguage.ts AND updates the store so every
  // subscribed component (nav, Profile, ...) re-renders immediately.
  //
  // This is the local half only. Writing the choice back to the user's
  // profile is actions.ts actionSetUiLanguage - callers reacting to a user
  // gesture should use that; this one is for applying a language the server
  // just told us about, where echoing it straight back would be pointless.
  doSetUiLanguage: (language: UiLocale) => void;
  // Colour theme (see ModelState.uiTheme). Persists to localStorage; the
  // ThemeBridge in main.tsx applies it to <html>.
  doSetUiTheme: (theme: UiTheme) => void;
  // Replace the install language list (get-config's translateLanguages,
  // narrowed to the renderable catalogue) and cache it for the next pre-login
  // render.
  doSetAvailableLanguages: (languages: readonly UiLocale[]) => void;
  // Chat-message translation language (see ModelState.chatLanguage). Local
  // half only, like doSetUiLanguage: the profile write is actions.ts
  // actionSetChatLanguage. `null` clears it back to "follow uiLanguage".
  doSetChatLanguage: (language: string | null) => void;
  // What the install's translation server can translate into, learned from
  // GET /apps/get-config (see ModelState.translateLanguages).
  doSetTranslateLanguages: (languages: readonly string[]) => void;
  doSetBillingEnabled: (enabled: boolean) => void;
}

export const createAppSlice: ImmerStateCreator<AppSliceInterface> = (
  set,
) => ({
  inited: false,
  currentUser: null,
  currentApp: null,
  apps: [],
  aiWidgetValues: {
    displayName: '',
    avatar: '',
  },
  // Phase 1 (Agents): default to empty lists; populated by actionListAgents on mount of AIBots page.
  agents: [],
  botInstances: [],
  selectedAgentId: null,
  // Hydrate `chatAppId` from localStorage on first store creation so that
  // re-opening the app picks up where the admin left off. The owner-session
  // itself is never persisted (it contains short-lived credentials); it
  // gets re-fetched lazily by Chat.tsx on mount when `chatAppId` is set.
  chatAppId: readPersistedChatAppId(),
  ownerSession: null,
  ownedApps: [],
  uiLanguage: initialUiLanguage,
  uiTheme: getPreferredUiTheme(),
  availableLanguages: [...getCachedAvailableLanguages()],
  // No localStorage seed on purpose: nothing renders in the chat language
  // before a session exists, so there is no flash of the wrong value to
  // prevent, and the server stays the single source of truth.
  chatLanguage: null,
  // Seeded from the last list get-config gave us, so the translation gate
  // (chatBootstrap's buildTranslatesConfig) doesn't spend the first paint of
  // every reload believing this install has no translation server. An install
  // that really has none keeps it empty, which is both the "hide the chat
  // language picker" and the "translates.enabled: false" signal.
  translateLanguages: [...getCachedTranslateLanguages()],
  billingEnabled: false,
  doSetUiLanguage: (language) => {
    setPreferredUiLanguage(language);
    // Before the store update: the re-render formats dates in the new locale.
    applyUiLocale(language);
    set((s) => {
      s.uiLanguage = language;
    });
  },
  doSetUiTheme: (theme) => {
    setPreferredUiTheme(theme);
    set((s) => {
      s.uiTheme = theme;
    });
  },
  doSetChatLanguage: (language) => {
    set((s) => {
      s.chatLanguage = language;
    });
  },
  doSetTranslateLanguages: (languages) => {
    setCachedTranslateLanguages(languages);
    // Copied into a mutable array: the store is an immer draft and callers
    // hand us a readonly slice of the config response.
    set((s) => {
      s.translateLanguages = [...languages];
    });
  },
  doSetBillingEnabled: (enabled) => {
    set((s) => {
      s.billingEnabled = enabled;
    });
  },
  doSetAvailableLanguages: (languages) => {
    setCachedAvailableLanguages(languages);
    // Copied into a mutable array: the store is an immer draft, and the
    // callers hand us a readonly slice of the catalogue.
    set((s) => {
      s.availableLanguages = [...languages];
    });
  },
  doSetUser: (user: ModelCurrentUser | null) => {
    set((s) => {
      s.currentUser = user;
    });
  },
  doClearState: () => {
    set((s) => {
      s.currentUser = null;
    });
  },
  // Merges only the PROFILE fields below, and only those actually present in
  // the payload.
  //
  // Two constraints meet here. It used to assign a fixed list of six fields
  // unconditionally, so any caller passing a subset silently blanked the rest
  // (a language-only update would have wiped the user's name and avatar out of
  // the store). But it can't merge the payload wholesale either: Visibility.tsx
  // hands it the entire user document from the API, and copying that in would
  // overwrite session-critical fields like `token` and the XMPP credential with
  // whatever that particular endpoint happened to serialize.
  //
  // An explicit allow-list satisfies both: subset updates are safe, and nothing
  // outside the profile can reach currentUser through this door.
  doUpdateUser: (userFieldsForUpdate) => {
    const MERGEABLE_PROFILE_FIELDS = [
      'firstName',
      'lastName',
      // Account > Security > Change email.
      'email',
      'description',
      'profileImage',
      'isAssetsOpen',
      'isProfileOpen',
      'appLanguage',
      'chatLanguage',
    ] as const;

    set((s) => {
      if (!s.currentUser) return;
      for (const key of MERGEABLE_PROFILE_FIELDS) {
        const value = userFieldsForUpdate[key];
        if (value === undefined) continue;
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (s.currentUser as any)[key] = value;
      }
    });
  },
  doSetCurrentApp: (app: ModelApp | null) => {
    set((s) => {
      s.currentApp = app;
    });
  },
  doAddApp: (app) => {
    set((s) => {
      const newApps = s.apps.concat([app]);
      s.apps = newApps;
    });
  },
  doSetApps: (apps) => {
    set((s) => {
      s.apps = apps;
    });
  },
  doSetApp: (app) => {
    set((s) => {
      if(s.apps.some((ap) => ap._id === app._id)) {
        s.apps = s.apps.map((ap) => ap._id === app._id ? app : ap);
      }
      s.apps = [...s.apps, app];
    });
  },
  doUpdateApp: (app) => {
    set((s) => {
      const newApps = s.apps.concat([]);
      const index = newApps.findIndex((el) => el._id === app._id);

      if (index !== -1) {
        newApps[index] = app;
      }

      if (s.currentApp?._id === app._id) {
        s.currentApp = app;
      }

      s.apps = newApps;
    });
  },
  doSetAiValues: (values) => {
    set((s) => {
      if(!values) return;

      const {avatar, displayName} = values;

      if (JSON.stringify(s.aiWidgetValues) === JSON.stringify(values)) return;

        s.aiWidgetValues.avatar = avatar;
        s.aiWidgetValues.displayName = displayName;
    });
  },
  doSetAgents: (agents) => {
    set((s) => {
      s.agents = agents;
    });
  },
  doUpsertAgent: (agent) => {
    set((s) => {
      const idx = s.agents.findIndex((a) => a.id === agent.id);
      if (idx >= 0) {
        s.agents[idx] = agent;
      } else {
        s.agents.push(agent);
      }
    });
  },
  doRemoveAgent: (id) => {
    set((s) => {
      s.agents = s.agents.filter((a) => a.id !== id);
      if (s.selectedAgentId === id) s.selectedAgentId = null;
    });
  },
  doSetBotInstances: (instances) => {
    set((s) => {
      s.botInstances = instances;
    });
  },
  doSelectAgent: (id) => {
    set((s) => {
      s.selectedAgentId = id;
    });
  },
  doSetChatAppId: (appId) => {
    // Persist eagerly so a hard reload restores the choice. Note we do NOT
    // clear `ownerSession` here - the caller (actionSwitchChatApp) is in
    // charge of pairing chatAppId with a freshly-minted session because
    // it has the API client.
    persistChatAppId(appId);
    set((s) => {
      s.chatAppId = appId;
    });
  },
  doSetOwnerSession: (session) => {
    set((s) => {
      s.ownerSession = session;
    });
  },
  doSetOwnedApps: (apps) => {
    set((s) => {
      s.ownedApps = apps;
    });
  },
});
