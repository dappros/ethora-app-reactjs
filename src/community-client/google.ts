// "Continue with Google" on the community pages: the web app's Google login
// (utils/firebase.ts, getUserCredsFromGoogle), the Firebase popup with the
// App's Firebase web config. Loaded on its own (main.tsx imports it when
// asked), so the chat does not carry Firebase.
import { deleteApp, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  browserPopupRedirectResolver,
  GoogleAuthProvider,
  inMemoryPersistence,
  initializeAuth,
  signInWithPopup,
  signOut,
  type Auth,
} from 'firebase/auth';

export interface GoogleConfig {
  apiKey: string;
  authDomain: string;
  projectId?: string;
  appId?: string;
}

export interface GoogleSignIn {
  idToken: string;
  accessToken: string;
  email: string;
}

let current: { key: string; app: FirebaseApp; auth: Auth } | null = null;
let count = 0;

// The Firebase app for this config, made once. The page keeps its own
// session, so Firebase keeps nothing in the browser.
export function prepare(config: GoogleConfig): Auth {
  const key = JSON.stringify(config);
  if (current?.key === key) return current.auth;
  if (current) void deleteApp(current.app).catch(() => undefined);
  const app = initializeApp(config, `community-google-${++count}`);
  const auth = initializeAuth(app, { persistence: inMemoryPersistence, popupRedirectResolver: browserPopupRedirectResolver });
  current = { key, app, auth };
  return auth;
}

// Opens the popup before anything is awaited, so that it counts as opened by
// the click. Throws Firebase's error (its code says what went wrong).
export async function signIn(config: GoogleConfig): Promise<GoogleSignIn> {
  const auth = prepare(config);
  const provider = new GoogleAuthProvider();
  provider.addScope('https://www.googleapis.com/auth/userinfo.email');
  provider.addScope('https://www.googleapis.com/auth/userinfo.profile');
  provider.setCustomParameters({ prompt: 'select_account' });
  const result = await signInWithPopup(auth, provider);
  const idToken = await result.user.getIdToken();
  const accessToken = GoogleAuthProvider.credentialFromResult(result)?.accessToken || '';
  const email = result.user.providerData[0]?.email || result.user.email || '';
  await signOut(auth).catch(() => undefined);
  if (!email) throw Object.assign(new Error('Google did not share an email address'), { code: 'auth/missing-email' });
  return { idToken, accessToken, email };
}
