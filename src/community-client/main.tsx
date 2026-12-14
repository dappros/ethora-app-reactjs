// The chat component for the community's public pages (backend
// modules/community). The pages are plain HTML served by the API, on any host
// or path; this is loaded into a topic page when a signed-in member starts to
// write, and takes the place of the page's read-only view of the room.
//
// Built by vite.community.config.ts into dist/community-client/, which the API
// fetches and serves under the community's own address.
import { Chat, XmppProvider } from '@ethora/chat-component';
import '@ethora/chat-component/main.css';
import './community.css';
import type { ComponentProps } from 'react';
import { createRoot } from 'react-dom/client';
import type { GoogleConfig, GoogleSignIn } from './google';

type ChatConfig = NonNullable<ComponentProps<typeof Chat>['config']>;

interface MountOptions {
  apiUrl: string;
  appId: string;
  // The member, as the sign-in API returned them, tokens included.
  user: Record<string, unknown> & { xmppUsername: string; xmppPassword: string };
  xmpp: { ws: string; host: string };
  room: string;
  primary: string;
  dark: boolean;
  // What the member has typed by the time the chat is there.
  draft?: () => string;
  refresh: () => Promise<{ accessToken: string; refreshToken?: string; xmppPassword?: string; fileToken?: string } | null>;
  // Told when the member has sent a message (the page's analytics).
  onSent?: () => void;
}

// React reads a text field through its own value setter; assigning .value
// alone would not tell it.
function fillDraft(root: HTMLElement, getDraft: () => string, done: () => void) {
  const field = root.querySelector<HTMLTextAreaElement | HTMLInputElement>('textarea, input[type="text"]:not([type="search"])');
  if (!field) return false;
  const draft = getDraft();
  if (draft) {
    const proto = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(field, draft);
    field.dispatchEvent(new Event('input', { bubbles: true }));
  }
  field.focus();
  done();
  return true;
}

function mount(el: HTMLElement, o: MountOptions): Promise<void> {
  const roomJID = `${o.room}@conference.${o.xmpp.host}`;
  const config = {
    appId: o.appId,
    baseUrl: o.apiUrl,
    userLogin: { enabled: true, user: o.user },
    xmppSettings: { devServer: o.xmpp.ws, host: o.xmpp.host, conference: `conference.${o.xmpp.host}` },
    refreshTokens: { enabled: true, refreshFunction: o.refresh },
    defaultRooms: [{ jid: roomJID, pinned: true }],
    initBeforeLoad: true,
    disableRooms: true,
    disableHeader: true,
    disableRoomMenu: true,
    disableNewChatButton: true,
    disablePublicChatsDirectory: true,
    chatHeaderSettings: { hide: true, disableCreate: true, hideSearch: true },
    colors: { primary: o.primary, secondary: o.dark ? '#1b2436' : '#f3f6fc' },
    colorScheme: o.dark ? 'dark' : 'light',
    eventHandlers: {
      onMessageSent: () => {
        try {
          o.onSent?.();
        } catch {
          // The page's own business; the chat goes on.
        }
      },
    },
  } as unknown as ChatConfig;

  createRoot(el).render(
    <XmppProvider config={config}>
      <Chat config={config} roomJID={roomJID} />
    </XmppProvider>
  );

  return new Promise((resolve, reject) => {
    const give = setTimeout(() => {
      watch.disconnect();
      reject(new Error('The chat did not open in time'));
    }, 30000);
    const watch = new MutationObserver(() => {
      const ready = fillDraft(el, o.draft || (() => ''), () => {
        clearTimeout(give);
        resolve();
      });
      if (ready) watch.disconnect();
    });
    watch.observe(el, { childList: true, subtree: true });
  });
}

// "Continue with Google" (./google.ts), loaded only when a page asks for it.
type Google = typeof import('./google');
let google: Google | null = null;
let googleLoading: Promise<Google> | null = null;
function loadGoogle(): Promise<Google> {
  if (!googleLoading) {
    googleLoading = import('./google').then(
      (m) => (google = m),
      (e) => {
        googleLoading = null;
        throw e;
      }
    );
  }
  return googleLoading;
}

// Loads the Firebase code and sets it up, so that googleSignIn can open the
// popup at once when the button is clicked.
function prepareGoogle(config: GoogleConfig): Promise<void> {
  return loadGoogle().then((m) => {
    m.prepare(config);
  });
}

// The Google popup: { idToken, accessToken, email }, or Firebase's error.
// Prepared, the popup opens in the click itself; otherwise after loading,
// which a browser may block.
function googleSignIn(config: GoogleConfig): Promise<GoogleSignIn> {
  return google ? google.signIn(config) : loadGoogle().then((m) => m.signIn(config));
}

declare global {
  interface Window {
    EthoraCommunityChat?: { mount: typeof mount; googleSignIn: typeof googleSignIn; prepareGoogle: typeof prepareGoogle };
  }
}

window.EthoraCommunityChat = { mount, googleSignIn, prepareGoogle };
window.dispatchEvent(new Event('ethora-community-chat'));
