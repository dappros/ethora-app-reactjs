import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { communityApi } from '../communityApi';
import { useAppStore } from '../store/useAppStore';

const LAST_KEY = 'communityApp-538';
const APP_COMMUNITY = /^\/app\/admin\/apps\/([0-9a-f]{24})\/community\/?$/;

// The sidebar's Community item. For a member of an App with a community, the
// feed; for an admin, the Community tab they last had open.
export function useCommunityLink(): string | null {
  const { pathname } = useLocation();
  const userAppId = useAppStore((s) => s.currentUser?.appId);
  const [isMember, setIsMember] = useState(false);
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
      .memberForums()
      .then((r) => !cancelled && setIsMember(r.enabled))
      .catch(() => !cancelled && setIsMember(false));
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

  if (isMember) return '/app/community';
  if (lastApp) return `/app/admin/apps/${lastApp}/community`;
  return null;
}
