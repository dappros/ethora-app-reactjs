import { Chat } from '@ethora/chat-component';
import React, { useEffect, useMemo, useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { toast } from 'react-toastify';
import {
  actionLoadOwnedApps,
  actionRefreshOwnerSession,
  actionSwitchChatApp,
} from '../actions';
import { OwnerEmptyChatNextStep } from '../components/Agents/OwnerEmptyChatNextStep';
import { createChatConfig } from '../config/chatBootstrap';
import { forgetParkedChatLink, linkedChatName, useChatLinkJoin } from '../hooks/useChatLinkJoin';
import { useChatComponentConfig } from '../hooks/useChatComponentConfig';
import { applyChatComponentConfig, withConfigUpdatedHandler } from '../lib/chatComponentConfig';
import { useIsMobileView } from '../hooks/useIsMobileView';
import { useTranslation } from '../i18n/useTranslation';
import { useAppStore } from '../store/useAppStore';
import { useResolvedUiTheme } from '../theme/useResolvedUiTheme';
import type { ModelApp, ModelCurrentUser, ModelOwnerSession } from '../models';

import { env } from '../config/env';
import { isEthoraHostedEnv } from '../utils/hostedEnv';
interface ChatComponentProps {
  // The app whose chat space is being rendered. For the legacy base-app
  // path this is the user's own currentApp; for owner-session mode this is
  // the app the admin selected via the switcher (looked up in the apps[]
  // list so we get the correct displayName / primaryColor / defaultRooms).
  config: ModelApp | null;
  // The base-app end user. Only used in legacy mode (no ownerSession).
  // When ownerSession is set, the chat-component binds the owner JID via
  // chatTokens.accessToken instead and ignores this.
  currentUser: ModelCurrentUser | null;
  ownerSession: ModelOwnerSession | null;
  // Open a scheduled call: select its room and show the pre-join panel once
  // signed in (the /call/:slug route, pages/CallJoin.tsx).
  scheduledCallSlug?: string;
  roomJID?: string;
  // Only `roomJID`, without the room list.
  singleRoom?: boolean;
}

// Build a user-readable summary of an axios error from /v2/apps/:id/owner-session.
// The backend's 502 response shape is:
//   { error: "Failed to provision owner gateway",
//     code: "OWNER_PROVISION_FAILED",
//     details: { reason: "...", xmppResponse: { status, statusText, data, code } } }
// We collapse those into a single human-readable line for the toast.
function formatOwnerSessionError(e: unknown): string {
  const err = e as {
    response?: {
      data?: {
        error?: string;
        details?: {
          reason?: string;
          xmppResponse?: {
            status?: number | null;
            statusText?: string | null;
            code?: string | null;
            data?: unknown;
          } | null;
        };
      };
    };
    message?: string;
  };
  const headline = err?.response?.data?.error || err?.message || 'unknown error';
  const reason = err?.response?.data?.details?.reason;
  const xmpp = err?.response?.data?.details?.xmppResponse;
  let xmppExtra = '';
  if (xmpp && (xmpp.status || xmpp.code || xmpp.data)) {
    const dataMsg =
      xmpp.data && typeof xmpp.data === 'object'
        ? (xmpp.data as { message?: string; reason?: string }).message ||
          (xmpp.data as { message?: string; reason?: string }).reason ||
          ''
        : typeof xmpp.data === 'string'
          ? xmpp.data
          : '';
    const parts = [
      xmpp.status ? `HTTP ${xmpp.status}` : null,
      xmpp.statusText || null,
      xmpp.code || null,
      dataMsg || null,
    ].filter(Boolean);
    if (parts.length) xmppExtra = ` [ejabberd: ${parts.join(' / ')}]`;
  }
  return `${headline}${reason ? `: ${reason}` : ''}${xmppExtra}`;
}

const MemoizedChat = React.memo(function ChatComponent({
  config,
  currentUser,
  ownerSession,
  scheduledCallSlug,
  roomJID,
  singleRoom,
}: ChatComponentProps) {
  // The override path packs the target app's appToken + a freshly-minted
  // owner JWT and a refreshFunction that re-mints it on expiry. We DON'T
  // touch localStorage / outer admin auth here, so the chat-component's
  // refreshes can never stomp on the admin's own session in this tab.
  // We also forward ownerSession itself so createChatConfig can build the
  // owner-shaped userLogin.user (preferred over jwtLogin on this deployment
  // because /v1/users/client expects type:'client' tokens we don't mint).
  // Reactive: recomputes chatConfig when the viewport crosses the mobile
  // breakpoint so room-list paddings update on resize, not just at load.
  const isMobileView = useIsMobileView();
  // The two independent language choices from Profile (store/appStore.ts).
  // uiLanguage feeds the chat-component's static captions; chatLanguage feeds
  // what messages are translated into. Both read reactively so switching
  // either one in Profile re-renders the chat live. chatLanguage is null until
  // the user picks one, which createChatConfig reads as "follow the app
  // language" - the same semantics the Profile row shows.
  const uiLanguage = useAppStore((s) => s.uiLanguage);
  const chatLanguage = useAppStore((s) => s.chatLanguage);
  // What the install's translation server can translate into (get-config's
  // translateLanguages). Gates in-chat message translation: empty and
  // createChatConfig hands the component translates.enabled:false, matching
  // what Profile does with its chat-language row.
  const translateLanguages = useAppStore((s) => s.translateLanguages);
  // Drives the subset of chat-component surfaces that follow host config -
  // see chatBootstrap.ts's getChatColors. Read reactively so switching the
  // app's theme recolours the chat live.
  const resolvedTheme = useResolvedUiTheme();

  const ownerOverride = useMemo(() => {
    if (!ownerSession) return undefined;
    return {
      appToken: ownerSession.appToken,
      chatToken: ownerSession.chatTokens.accessToken,
      ownerSession,
      refreshFunction: async () => {
        try {
          const fresh = await actionRefreshOwnerSession();
          if (!fresh) return null;
          return {
            accessToken: fresh.chatTokens.accessToken,
            refreshToken: fresh.chatTokens.refreshToken,
            xmppPassword: fresh.owner.xmppPassword,
            fileToken: fresh.chatTokens.fileToken,
          };
        } catch {
          return null;
        }
      },
    };
  }, [ownerSession]);

  const chatConfig = useMemo(
    () =>
      createChatConfig({
        app: config,
        chatToken: currentUser?.token || null,
        isMobileView,
        appTranslate: uiLanguage,
        chatTranslate: chatLanguage,
        translateLanguages,
        // Forwarding currentUser lets createChatConfig set userLogin from the
        // base-app User's xmpp creds when no owner override is active. This
        // is the load-bearing fix for the email-login path because the
        // upstream-only jwtLogin flow expects a type:'client' JWT from
        // /v1/users/client that loginWithEmail doesn't produce.
        currentUser,
        ownerOverride,
        resolvedTheme,
      }),
    [
      config,
      currentUser?.token,
      currentUser?.xmppUsername,
      currentUser?.xmppPassword,
      currentUser?.fileToken,
      currentUser?._id,
      ownerOverride,
      isMobileView,
      uiLanguage,
      chatLanguage,
      translateLanguages,
      resolvedTheme,
    ]
  );

  // `scheduledCallSlug` exists from the chat-component release that ships
  // scheduled calls. It goes through a spread so this file also compiles
  // against the older pinned release, where the prop is simply ignored and
  // the chat still opens on `roomJID` (without the pre-join panel).
  const callProps = scheduledCallSlug ? { scheduledCallSlug } : {};

  // What the operator saved in the Chat component tab, applied on top of the
  // config above. The chat waits for the FIRST read (it settles even when it
  // fails) so it starts once, with the final config. After that the config is
  // re-read when the server says it changed (the SDK's update callback), when
  // the admin saves in this browser, and when the page returns to the
  // foreground, and the chat takes the new look in place: nothing reconnects
  // and no state is reset, the SDK applies colours, fonts and layout switches
  // to the mounted chat.
  const appIdForConfig = config?._id;
  const { record: serverConfig, refresh: refreshServerConfig } = useChatComponentConfig(appIdForConfig);
  const finalConfig = useMemo(
    () =>
      withConfigUpdatedHandler(applyChatComponentConfig(chatConfig, serverConfig), (event) =>
        refreshServerConfig(event.version)
      ),
    [chatConfig, serverConfig, refreshServerConfig]
  );

  const singleRoomConfig = useMemo(
    () => (singleRoom ? { ...finalConfig, disableRooms: true, defaultRooms: [], disableNewChatButton: true, pushNotifications: { ...finalConfig.pushNotifications, permissionBanner: { enabled: false } } } : null),
    [singleRoom, finalConfig]
  );

  if (appIdForConfig && serverConfig === null) return null;

  return <Chat config={singleRoomConfig || finalConfig} roomJID={roomJID} {...callProps} />;
});

// Header App-switcher (Option A). For tenant admins with at least one
// owned app, render a dropdown that lets them pick which app's chat space
// is active in this tab. Two non-obvious decisions baked in here:
//
//   1. We always include "Base app (your account)" as the first option so
//      admins can revert to the default end-user experience without
//      clearing localStorage by hand.
//   2. A static label replaces the dropdown only when there is nothing to
//      switch to: the admin's only app is the base app itself. One created
//      app is already a choice (base app or that app).
function ChatAppSwitcher({
  apps,
  currentApp,
  chatAppId,
  onSwitch,
  switching,
}: {
  apps: Array<ModelApp>;
  currentApp: ModelApp | null;
  chatAppId: string | null;
  onSwitch: (appId: string | null) => void;
  switching: boolean;
}) {
  const { t } = useTranslation();
  const ownedApps = apps; // server already filters to the admin's own apps
  // Visible label for the "no override" option - "(base app)" makes it
  // obvious to the admin that this is their account-level identity, not
  // a shadow gateway tied to any particular owned app.
  const baseLabel = currentApp
    ? `${currentApp.displayName} ${t('chat.baseAppSuffix')}`
    : t('chat.baseApp');

  if (ownedApps.length === 0) {
    return null;
  }

  if (!chatAppId && ownedApps.every((a) => a._id === currentApp?._id)) {
    return (
      <div className="flex flex-col items-start text-sm font-sans">
        <span className="text-gray-500 text-xs">
          {t('chat.switcherLabel')}
        </span>
        <span className="font-medium">{baseLabel}</span>
      </div>
    );
  }

  return (
    <div className="flex min-w-0 items-center gap-2 text-sm font-sans">
      <label htmlFor="chat-app-switcher" className="text-gray-500 text-xs whitespace-nowrap">
        {t('chat.switcherLabel')}
      </label>
      <select
        id="chat-app-switcher"
        data-testid="chat-app-switcher"
        value={chatAppId || ''}
        disabled={switching}
        onChange={(e) => onSwitch(e.target.value || null)}
        className="min-w-0 flex-1 md:flex-none truncate rounded-xl border border-gray-300 px-3 py-2 bg-white outline-none disabled:opacity-50"
      >
        <option value="">{baseLabel}</option>
        {ownedApps.map((a) => (
          <option key={a._id} value={a._id}>
            {a.displayName}
          </option>
        ))}
      </select>
      {switching && (
        <span className="text-xs text-gray-500">
          {t('chat.switching')}
        </span>
      )}
    </div>
  );
}

// One room of the signed-in member's own App and nothing around it.
export function SingleRoomChat({ roomJID }: { roomJID: string }) {
  const config = useAppStore((s) => s.currentApp);
  const currentUser = useAppStore((s) => s.currentUser);
  return <MemoizedChat config={config} currentUser={currentUser} ownerSession={null} roomJID={roomJID} singleRoom />;
}

interface ChatPageProps {
  scheduledCallSlug?: string;
  roomJID?: string;
  // Rendered inside an App's page (/app/admin/apps/:appId/chats): the App
  // header replaces this page's title and switcher, and the chat context is
  // switched to that App on mount, the same switch the App's Chats tab
  // used to do before opening /app/chat.
  embeddedAppId?: string;
}

export default function ChatPage({ scheduledCallSlug, roomJID, embeddedAppId }: ChatPageProps = {}) {
  const { t } = useTranslation();
  const config = useAppStore((s) => s.currentApp);
  // Use the dedicated ownedApps slot, not the paginated `apps` slot. The
  // latter only holds whichever page of AdminApps the admin last viewed
  // (limit=10 by default), so reading it here would mean the dropdown
  // shows ~5 of N owned apps and changes content based on the AdminApps
  // page state. ownedApps is loaded with a high limit by
  // actionLoadOwnedApps below.
  const apps = useAppStore((s) => s.ownedApps);
  const isAdmin = useAppStore((s) => s.currentApp?.isAllowedNewAppCreate);
  const chatAppId = useAppStore((s) => s.chatAppId);
  const ownerSession = useAppStore((s) => s.ownerSession);
  const currentUser = useAppStore((s) => s.currentUser);

  const [switching, setSwitching] = useState(false);
  const navigate = useNavigate();
  const [linkChat, setLinkChat] = useState(() =>
    roomJID || scheduledCallSlug ? null : linkedChatName(window.location.search)
  );
  const userAppId = currentUser?.appId;
  const gatedLinkChat =
    linkChat && !chatAppId && userAppId && linkChat.startsWith(`${userAppId}_`) ? linkChat : null;
  const { state: linkState } = useChatLinkJoin(gatedLinkChat);

  const leaveDeniedLink = () => {
    forgetParkedChatLink();
    navigate('/app/chat', { replace: true });
    setLinkChat(null);
  };

  // Load the full owned-apps list once on mount, independent of the
  // paginated AdminApps view. Failures are non-fatal: the dropdown
  // simply won't render, which is the same behaviour as a fresh tenant
  // with no owned apps (and matches our existing zero-app guard in
  // ChatAppSwitcher). Errors are logged so the operator can debug.
  useEffect(() => {
    if (!isAdmin) return;
    actionLoadOwnedApps().catch((e: unknown) => {
      console.warn('[Chat] Failed to load owned apps for switcher:', e);
    });
  }, [isAdmin]);

  // Hydrate ownerSession on mount when chatAppId was restored from
  // localStorage. We don't persist the session itself (it contains
  // short-lived JWTs); a fresh /owner-session call on mount is cheap and
  // gives us a long-lived token in one round-trip.
  useEffect(() => {
    if (!chatAppId) return;
    if (ownerSession?.appId === chatAppId) return; // already hydrated

    let cancelled = false;
    setSwitching(true);
    actionSwitchChatApp(chatAppId)
      .catch((e: unknown) => {
        if (cancelled) return;
        // Most likely cause: the admin lost ACL on this app (it was
        // deleted, or ownership was transferred). Drop the persisted
        // chatAppId and fall back to the base-app user so the page still
        // renders something useful. Surface the underlying server reason
        // (details.reason + xmppResponse) into the toast so the operator
        // can see e.g. "xmpp registration failed (HTTP 401): unauthorized"
        // without digging through dev tools.
        console.warn('[Chat] Failed to hydrate owner session, reverting to base app:', e);
        toast.error(
          t('chat.toastRestoreFailed') + formatOwnerSessionError(e)
        );
        actionSwitchChatApp(null).catch(() => {});
      })
      .finally(() => {
        if (!cancelled) setSwitching(false);
      });
    return () => {
      cancelled = true;
    };
    // chatAppId is the only input that should re-trigger; ownerSession's
    // own app-id check above covers the "already hydrated" case.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chatAppId]);

  // Resolve which app the chat-component should believe it's in. In
  // owner-session mode this comes from `apps[chatAppId]`; otherwise we use
  // the admin's own currentApp.
  const effectiveApp: ModelApp | null = useMemo(() => {
    if (ownerSession && chatAppId) {
      return apps.find((a) => a._id === chatAppId) || null;
    }
    return config;
  }, [apps, chatAppId, config, ownerSession]);

  const allowedDomains =
    env.VITE_APP_ALLOWED_DOMAINS?.split(',') || [];
  const currentDomain = window.location.hostname;
  // The demo wording is for Ethora's hosted service; a self-hosted server's
  // base app is the operator's own.
  const hostedSuffix = isEthoraHostedEnv() ? '' : '.selfHosted';

  // Embedded in an App's page: make sure the chat context is that App.
  // chatAppId is global (persisted), so it stays on this App afterwards:
  // the sidebar Chats item then opens this App's chats until the switcher
  // there is changed, exactly as after the old tab link.
  useEffect(() => {
    if (!embeddedAppId || chatAppId === embeddedAppId) return;
    void handleSwitch(embeddedAppId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [embeddedAppId]);

  const handleSwitch = async (nextAppId: string | null) => {
    setSwitching(true);
    try {
      await actionSwitchChatApp(nextAppId);
    } catch (e: unknown) {
      // Surface every diagnostic we have - top-level error, details.reason,
      // and xmppResponse (status + body from ejabberd's HTTP API) - so the
      // operator can pinpoint the failure without dev tools or grepping
      // API logs.
      toast.error(t('chat.toastSwitchFailed') + formatOwnerSessionError(e));
    } finally {
      setSwitching(false);
    }
  };

  const embeddedEmpty =
    embeddedAppId && chatAppId === embeddedAppId && apps.some((a) => a._id === embeddedAppId && !(a.defaultRooms?.length || 0));

  return (
    <div className={embeddedAppId ? 'grid h-full grid-rows-[auto,_minmax(0,1fr)]' : 'grid grid-rows-[auto,_1fr] gap-0 md:gap-4 h-full abc'}>
      {embeddedAppId ? (
        <div className={embeddedEmpty ? 'p-3' : ''}>{embeddedEmpty && <OwnerEmptyChatNextStep appId={embeddedAppId} />}</div>
      ) : (
      // On a phone only the switcher shows here: AppMenu has the page title.
      <div className={`${isAdmin && apps.length > 0 ? 'flex px-4 py-2' : 'hidden'} md:flex md:px-8 md:py-0 flex-col justify-between items-stretch md:items-center md:flex-row md:min-h-[40px] md:gap-4`}>
        <div className="hidden md:block font-varela text-[34px] leading-none">
          {t('chat.heading')}
        </div>
        {/* App Switcher: only meaningful for admins with owned apps. End
            users on a multi-tenant signup have no apps[] entries so the
            switcher hides itself entirely. */}
        {isAdmin && (
          <ChatAppSwitcher
            apps={apps}
            currentApp={config}
            chatAppId={chatAppId}
            onSwitch={handleSwitch}
            switching={switching}
          />
        )}
        {/* Context-aware admin nudge. Three variants:
            (1) Base app, no owned apps yet  -> invite to create one.
            (2) Base app, has owned apps     -> point at the switcher above.
            (3) Own-app context, no default rooms yet -> deep link to the
                Chats tab in that app's Settings.
            Variants 1 and 2 only render on the hosted-demo domains
            (allowedDomains); variant 3 is universally useful so we show it
            in enterprise installs too. */}
        <div className="hidden md:block">
        {isAdmin && (() => {
          if (chatAppId) {
            // Variant 3: in a child-app context with no chats configured.
            // Read defaultRooms straight off the ownedApps list (not via
            // effectiveApp, which is gated on ownerSession landing -
            // during the switch transition that would briefly point at
            // the base app and we'd misjudge the chat count).
            const targetApp = apps.find((a) => a._id === chatAppId);
            if (!targetApp) return null; // owned-apps list still loading
            if ((targetApp.defaultRooms?.length || 0) > 0) return null;
            return <OwnerEmptyChatNextStep appId={chatAppId} />;
          }
          if (!allowedDomains.includes(currentDomain)) return null;
          if (apps.length === 0) {
            // Variant 1: hosted demo, no owned apps yet.
            return (
              <div className="bg-yellow-100 dark:bg-yellow-900/30 dark:border-yellow-900/60 px-4 py-2 text-sm border max-w-[640px]">
                {t(`chat.demoNoAppsBanner.prefix${hostedSuffix}`)}
                <NavLink to="/app/admin/apps" className="text-brand-500 underline">
                  {t('chat.demoNoAppsBanner.linkText')}
                </NavLink>
                {t(`chat.demoNoAppsBanner.suffix${hostedSuffix}`)}
              </div>
            );
          }
          // Variant 2: hosted demo, has owned apps - point at the switcher.
          return (
            <div className="bg-yellow-100 dark:bg-yellow-900/30 dark:border-yellow-900/60 px-4 py-2 text-sm border max-w-[640px]">
              {t(`chat.demoHasAppsBanner${hostedSuffix}`)}
            </div>
          );
        })()}
        </div>
        <div className="hidden md:block" />
      </div>
      )}
      <div className="row-start-2 min-h-0 md:m-0 rounded-none md:rounded-2xl bg-white px-0 overflow-hidden">
        {/* Keyed remount: when chatAppId changes we want a fresh XMPP
            socket and fresh chat-component state. React's reconciliation
            of MemoizedChat alone wouldn't recreate the underlying XMPP
            connection because the chat-component manages it imperatively
            in its own provider. The key forces a clean re-mount.

            Gated on ownerSession matching chatAppId for child apps -
            actionSwitchChatApp sets chatAppId optimistically (so a
            refresh mid-flight lands on the right context) but the
            owner-session HTTP call lags by ~200-400ms. If we render
            MemoizedChat while chatAppId is set but ownerSession isn't
            matched yet, the chat-component opens its WebSocket with
            currentUser's base-app credentials and SASL-binds as the
            wrong JID. By the time ownerSession arrives the XMPP
            connection is already wedged. Rendering a placeholder
            until the credentials catch up keeps the chat-component
            from seeing inconsistent state. */}
        {chatAppId && ownerSession?.appId !== chatAppId ? (
          <div className="flex items-center justify-center min-h-[400px] text-sm text-gray-500 font-sans">
            {t('chat.switchingContext')}
          </div>
        ) : linkState === 'denied' || linkState === 'notFound' ? (
          <div
            className="h-full min-h-[320px] flex items-center justify-center p-6"
            data-testid="chat-link-denied"
            data-reason={linkState}
          >
            <div className="max-w-[440px] text-center flex flex-col items-center gap-3 font-sans">
              <h1 className="text-2xl font-medium">
                {t(linkState === 'notFound' ? 'chat.linkNotFound.title' : 'chat.linkDenied.title')}
              </h1>
              <p className="text-gray-600">
                {t(linkState === 'notFound' ? 'chat.linkNotFound.description' : 'chat.linkDenied.description')}
              </p>
              <button
                type="button"
                onClick={leaveDeniedLink}
                className="mt-2 rounded-xl bg-brand-500 hover:bg-brand-darker text-white px-4 py-2"
              >
                {t('chat.linkDenied.back')}
              </button>
            </div>
          </div>
        ) : (
          <MemoizedChat
            key={chatAppId || 'base'}
            config={effectiveApp}
            currentUser={currentUser}
            ownerSession={ownerSession}
            scheduledCallSlug={scheduledCallSlug}
            roomJID={roomJID}
          />
        )}
      </div>
    </div>
  );
}
