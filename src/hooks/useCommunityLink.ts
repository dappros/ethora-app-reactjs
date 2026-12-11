import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { communityApi } from '../communityApi';
import { useAppStore } from '../store/useAppStore';

// The community has its own pages (public); the web app holds its admin tab.
type CommunityLink = { kind: 'public' | 'admin'; to: string };

const LAST_KEY = 'communityApp-538';
const APP_COMMUNITY = /^\/app\/admin\/apps\/([0-9a-f]{24})\/community\/?$/;

// The sidebar's Community item. For a member of an App with a community, the
// way to its pages; for an admin, the Community tab they last had open.
export function useCommunityLink(): CommunityLink | null {
  const { pathname } = useLocation();
  const userAppId = useAppStore((s) => s.currentUser?.appId);
  const [publicUrl, setPublicUrl] = useState<string | null>(null);
  const [lastApp, setLastApp] = useState<string | null>(() => {
    try {
      return localStorage.getItem(LAST_KEY);
    } catch {
      return null;
    }
  });

  useEffect(() => {
    if (!userAppId) return;
    let cancelled = false;
    communityApi
      .member()
      .then((r) => !cancelled && setPublicUrl(r.enabled ? r.url || null : null))
      .catch(() => !cancelled && setPublicUrl(null));
    return () => {
      cancelled = true;
    };
  }, [userAppId]);

  useEffect(() => {
    const appId = APP_COMMUNITY.exec(pathname)?.[1];
    if (!appId) return;
    setLastApp(appId);
    try {
      localStorage.setItem(LAST_KEY, appId);
    } catch {
      /* storage unavailable */
    }
  }, [pathname]);

  if (publicUrl) return { kind: 'public', to: publicUrl };
  if (lastApp) return { kind: 'admin', to: `/app/admin/apps/${lastApp}/community` };
  return null;
}
