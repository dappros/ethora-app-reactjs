import { usePushNotifications } from '@ethora/chat-component';
import hexToRgba from 'hex-to-rgba';
import { useEffect, useMemo, useState } from 'react';
import { Outlet } from 'react-router-dom';
import { actionGetConfig } from './actions';
import { Loading } from './components/Loading';
import { ReconnectingBanner } from './components/ReconnectingBanner';
import { buildPushNotificationsConfig, PUSH_CLICK_PATH } from './config/chatBootstrap';
import { useBrowserBarInset } from './hooks/useBrowserBarInset';
import { useCaptureParams } from './hooks/useCaptureParams';
import { useTrackUrl } from './hooks/useTrackUrl';
import { withTracking } from './hooks/withTracking';
import { useTranslation } from './i18n/useTranslation';
import { useAppStore } from './store/useAppStore';
import { initFirebase } from './utils/firebase';
import { useHandleRedirectLogin } from './hooks/useHandleRedirectLogin';

import { env } from './config/env';
export function Fallback() {
  return <p>Performing initial data load</p>;
}

function getBootstrapDomainName(): string | undefined {
  if (typeof window !== 'undefined') {
    const hostname = window.location.hostname;
    const hostedRoot = env.VITE_HOSTED_APPS_ROOT_DOMAIN?.trim();

    // On a hosted-apps subdomain (e.g. tenant.chat.ethora.com),
    // always derive from the URL -- the build-time VITE_DOMAIN_NAME
    // is the base app's slug and must not override tenant identity.
    if (hostedRoot && hostname.endsWith('.' + hostedRoot)) {
      const subdomain = hostname.slice(0, -(hostedRoot.length + 1));
      if (subdomain && !subdomain.includes('.')) {
        return subdomain;
      }
    }

    if (!hostname || hostname === 'localhost' || /^\d+\.\d+\.\d+\.\d+$/.test(hostname)) {
      return env.VITE_DOMAIN_NAME?.trim() || undefined;
    }
  }

  const configuredDomain = env.VITE_DOMAIN_NAME?.trim();
  if (configuredDomain) {
    return configuredDomain;
  }

  if (typeof window === 'undefined') {
    return undefined;
  }

  const [subdomain] = window.location.hostname.split('.');
  return subdomain || undefined;
}

function App() {
  const currentApp = useAppStore((s) => s.currentApp);

  const { t } = useTranslation();
  const [bootstrapAttempt, setBootstrapAttempt] = useState(0);
  const [bootstrapFailed, setBootstrapFailed] = useState(false);

  // A failed or timed-out config load shows a retry screen instead of an
  // endless spinner.
  useEffect(() => {
    let active = true;
    void actionGetConfig(getBootstrapDomainName()).catch(() => {
      if (active) setBootstrapFailed(true);
    });
    return () => {
      active = false;
    };
  }, [bootstrapAttempt]);

  const pushConfig = useMemo(() => buildPushNotificationsConfig(), []);
  const pushOptions = useMemo(
    () => ({
      enabled: pushConfig.enabled,
      softAsk: pushConfig.softAsk,
      clickPath: PUSH_CLICK_PATH,
      firebaseConfig: pushConfig.firebaseConfig,
      vapidPublicKey: env.VITE_VAPID_PUBLIC_KEY,
    }),
    [pushConfig]
  );
  usePushNotifications(pushOptions);

  useEffect(() => {
    if (currentApp) {
      initFirebase();
    }
  }, [currentApp]);


  useEffect(() => {
    if (currentApp) {
      const primaryColor = currentApp.primaryColor;
      document.documentElement.style.setProperty(
        '--bg-brand-primary',
        primaryColor
      );
      document.documentElement.style.setProperty(
        '--bg-auth-background',
        hexToRgba(primaryColor, '0.05')
      );
      // Hover wash for the dark theme: 5% of the brand colour is invisible
      // on a dark surface (see --brand-hover in index.css).
      document.documentElement.style.setProperty(
        '--bg-auth-background-dark',
        hexToRgba(primaryColor, '0.16')
      );
      const res = hexToRgba(primaryColor);
      if (res) {
        const match = res.match(/\d+(\.\d+)?/g);
        if (match) {
          const arr = match.map(Number);
          let [r, g, b] = arr;
          // rgba(r, g, b, a): the alpha is the fourth number. Taking the
          // first made the hover colour transparent for any brand colour
          // without red (the default #0052CD), so brand buttons vanished on hover.
          const a = arr.length > 3 ? arr[3] : 1;
          r = Math.ceil(r * 0.8);
          g = Math.ceil(g * 0.8);
          b = Math.ceil(b * 0.8);
          const newColor = `rgba(${r},${g},${b},${a})`;
          document.documentElement.style.setProperty(
            '--brand-darker',
            newColor
          );
        }
      }
    }
  }, [currentApp]);

  useBrowserBarInset();
  useCaptureParams();
  useTrackUrl();
  useHandleRedirectLogin();

  if (currentApp) {
    return (
      <>
        <ReconnectingBanner />
        <Outlet />
      </>
    );
  }
  if (!bootstrapFailed) {
    return (
      <>
        <ReconnectingBanner />
        <Loading></Loading>
      </>
    );
  }

  return (
    <main className="grid min-h-dvh place-items-center bg-white p-6 text-gray-950">
      <div className="w-full max-w-sm rounded-2xl border border-gray-200 p-6">
        <div role="alert">
          <h1 className="text-xl font-semibold">{t('appBootstrap.loadFailed')}</h1>
          <p className="mt-2 text-sm text-gray-600">{t('appBootstrap.tryAgainHint')}</p>
        </div>
        <button
          type="button"
          className="mt-5 rounded-lg bg-brand-500 px-4 py-2 text-sm font-semibold text-white"
          onClick={() => {
            setBootstrapFailed(false);
            setBootstrapAttempt((attempt) => attempt + 1);
          }}
        >
          {t('appBootstrap.retry')}
        </button>
      </div>
    </main>
  );
}

export default withTracking(App);
