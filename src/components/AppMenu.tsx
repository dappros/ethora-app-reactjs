import cn from 'classnames';
import { useMemo, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { useTranslation } from '../i18n/useTranslation';
import { useAppStore } from '../store/useAppStore';
import { isBaseAppHost } from '../utils/appHost';
import { IconAccount } from './Icons/IconAccount';
import { IconAdmin } from './Icons/IconAdmin';
import { IconAgents } from './Icons/IconAgents';
import { IconBilling } from './Icons/IconBilling';
import { IconChat } from './Icons/IconChat';
import { IconCommunity } from './Icons/IconCommunity';
import { IconHelp } from './Icons/IconHelp';
import { IconLicense } from './Icons/IconLicense';
import { IconMenuBurger } from './Icons/IconMenuBurger';
import { IconSettings } from './Icons/IconSettings';
import { IconTrustSafety } from './Icons/IconTrustSafety';
import { LanguageSwitcher } from './LanguageSwitcher';
import { MobileMenuModal } from './modal/MobileMenuModal';
import { ProfilePageUserIcon } from './ProfilePageUserIcon';
import { ThemeToggle } from './ThemeToggle';
import { UnreadBadge } from './UnreadBadge';

import { env } from '../config/env';
import { useLicenseStatus } from '../hooks/useLicenseStatus';
import { useCommunityLink } from '../hooks/useCommunityLink';
import { useSectionLink } from '../hooks/useSectionMemory';
const ITEM_CLASS =
  'flex group hover:bg-gray-100 flex-col items-center justify-center w-[80px] h-[64px] px-1 rounded-xl aria-[current=page]:bg-brand-150';
const LABEL_CLASS =
  'text-center font-sans text-xs max-w-full truncate group-aria-[current=page]:text-brand-500';
const ITEM_WRAP_CLASS = 'py-[3px] first:pt-0 last:pb-0';

// Title in the phone header, by the second part of the path (/app/<part>).
const MOBILE_TITLE_KEYS: Record<string, string> = {
  admin: 'uiLabels.admin',
  chat: 'nav.chats',
  community: 'nav.community',
  help: 'nav.help',
  profile: 'nav.profile',
  account: 'nav.account',
};

// Billing sells hosted plans, so it shows only where the API says it does
// (get-config billingEnabled: Stripe configured). Self-hosted installs never
// see it; the route itself stays for deep links.
export function AppMenu() {
  const community = useCommunityLink();
  // Sidebar targets that bring back the last place in each section.
  const appsLink = useSectionLink('apps');
  const agentsLink = useSectionLink('agents');
  const serverLink = useSectionLink('server');
  const hubLink = useSectionLink('trustSafety');
  const location = useLocation();
  const [isMobileMenuVisible, setMobileMenuVisible] = useState(false);
  const { t } = useTranslation();
  const currentUser = useAppStore((s) => s.currentUser);
  const isAdmin = useAppStore((s) => s.currentApp?.isAllowedNewAppCreate);
  const aiEnabled = env.VITE_AI_FEATURE_ENABLED === 'true';
  // The server's admin can turn agents off for everyone (Server settings > AI).
  const { status: licenseStatus } = useLicenseStatus();
  const agentsOff = licenseStatus?.operator?.aiAgents === false;
  // Apps / Agents / Billing / Help belong to the base app (app.<root>). An app
  // created inside it is served from its own subdomain and shows chat only.
  const isBaseApp = isBaseAppHost();
  const billingEnabled = useAppStore((s) => s.billingEnabled);
  const showBilling = isBaseApp && billingEnabled;

  const getPageTitle = useMemo(() => {
    const parts = location.pathname.split('/').filter(Boolean);

    const titleKey = MOBILE_TITLE_KEYS[parts[1]];
    if (titleKey) return t(titleKey);

    if (parts.length > 1) {
      return parts[1].charAt(0).toUpperCase() + parts[1].slice(1);
    }

    return 'Ethora';
  }, [location.pathname, t]);

  if (!currentUser) {
    return null;
  }

  return (
    <div data-testid="app-menu" className="bg-white md:fixed p-2 flex justify-between items-center h-full md:h-[calc(var(--app-height)-32px)] md:rounded-2xl md:self-start md:flex-col">
      <div className="flex-1 flex md:hidden">
        <button onClick={() => setMobileMenuVisible(!isMobileMenuVisible)}>
          <IconMenuBurger />
        </button>
      </div>
      <div className="mx-2 min-w-0 truncate font-varela text-[24px] leading-tight md:hidden block">
        {getPageTitle}
      </div>
      <div className="hidden md:flex flex-col divide-y divide-gray-100">
        {isAdmin && isBaseApp && (
          <div className={ITEM_WRAP_CLASS}>
            <NavLink to={appsLink.to} state={appsLink.state} className={ITEM_CLASS}>
              <IconAdmin />
              <div className={LABEL_CLASS}>{t('nav.apps')}</div>
            </NavLink>
          </div>
        )}
        <div className={ITEM_WRAP_CLASS}>
          <NavLink to="/app/chat" className={ITEM_CLASS}>
            <div className="relative">
              <IconChat />
              <UnreadBadge className="absolute -top-1 -end-2" />
            </div>
            <div className={LABEL_CLASS}>{t('nav.chats')}</div>
          </NavLink>
        </div>
        {community && (
          <div className={ITEM_WRAP_CLASS}>
            {community.kind === 'public' ? (
              <a href={community.to} className={ITEM_CLASS}>
                <IconCommunity />
                <div className={LABEL_CLASS}>{t('nav.community')}</div>
              </a>
            ) : (
              <NavLink to={community.to} className={ITEM_CLASS}>
                <IconCommunity />
                <div className={LABEL_CLASS}>{t('nav.community')}</div>
              </NavLink>
            )}
          </div>
        )}
        {isAdmin && isBaseApp && !agentsOff && (
          <div className={ITEM_WRAP_CLASS}>
            <NavLink
              to={agentsLink.to}
              state={agentsLink.state}
              title={
                aiEnabled
                  ? undefined
                  : t('uiLabels.aiDisabled')
              }
              className={cn(ITEM_CLASS, {
                'cursor-not-allowed pointer-events-none opacity-50': !aiEnabled,
              })}
            >
              <IconAgents />
              <div className={LABEL_CLASS}>{t('nav.agents')}</div>
            </NavLink>
          </div>
        )}
        {isAdmin && showBilling && (
          <div className={ITEM_WRAP_CLASS}>
            <NavLink to="/app/admin/billing" className={ITEM_CLASS}>
              <IconBilling />
              <div className={LABEL_CLASS}>{t('nav.billing')}</div>
            </NavLink>
          </div>
        )}
        {isAdmin && isBaseApp && (
          <div className={ITEM_WRAP_CLASS}>
            <NavLink to="/app/admin/license" className={ITEM_CLASS}>
              <IconLicense />
              <div className={LABEL_CLASS}>{t('nav.license')}</div>
            </NavLink>
          </div>
        )}
        {isBaseApp &&
          (currentUser?.isSuperAdmin?.read ||
            currentUser?.isSuperAdmin?.write) && (
            <div className={ITEM_WRAP_CLASS}>
              <NavLink to={serverLink.to} state={serverLink.state} className={ITEM_CLASS}>
                <IconSettings />
                <div className={LABEL_CLASS}>{t('nav.serverSettings')}</div>
              </NavLink>
            </div>
          )}
        {/* T&S hub (Trust & Safety): superadmins with write access. */}
        {isBaseApp && currentUser?.isSuperAdmin?.write && (
          <div className={ITEM_WRAP_CLASS}>
            <NavLink to={hubLink.to} state={hubLink.state} className={ITEM_CLASS} title={t('nav.trustSafetyTitle')}>
              <IconTrustSafety />
              <div className={LABEL_CLASS}>{t('nav.trustSafety')}</div>
            </NavLink>
          </div>
        )}
        {isBaseApp && (
          <div className={ITEM_WRAP_CLASS}>
            <NavLink to="/app/help" className={ITEM_CLASS}>
              <IconHelp />
              <div className={LABEL_CLASS}>{t('nav.help')}</div>
            </NavLink>
          </div>
        )}
      </div>
      <div className="flex-1 flex items-center justify-end gap-2 md:flex-none md:block">
        <LanguageSwitcher className="md:hidden" />
        <ThemeToggle size="sm" className="md:hidden" />
        <div className="md:divide-y md:divide-gray-100">
          <div className={ITEM_WRAP_CLASS}>
            <NavLink
              to="/app/profile"
              className="flex hover:bg-gray-100 group flex-col items-center justify-center md:w-[80px] md:h-[64px] md:px-1 rounded-xl aria-[current=page]:bg-brand-150"
            >
              <ProfilePageUserIcon
                firstName={currentUser.firstName}
                lastName={currentUser.lastName}
                profileImage={currentUser.profileImage}
                width="40px"
                height="40px"
                className="border border-brand-500 rounded-full"
                small={true}
              />
              <div className="hidden md:block group-aria-[current=page]:text-brand-500 text-center font-sans text-xs max-w-full truncate">
                {t('nav.profile')}
              </div>
            </NavLink>
          </div>
          <div className={cn(ITEM_WRAP_CLASS, 'hidden md:block')}>
            <NavLink
              to="/app/account"
              className="hidden group hover:bg-gray-100 flex-col items-center justify-center md:flex md:w-[80px] md:h-[64px] md:px-1 rounded-xl aria-[current=page]:bg-brand-150"
            >
              <IconAccount />
              <div className="hidden md:block text-center font-sans text-xs max-w-full truncate group-aria-[current=page]:text-brand-500">
                {t('nav.account')}
              </div>
            </NavLink>
          </div>
        </div>
      </div>
      {isMobileMenuVisible && (
        <MobileMenuModal
          isAdmin={isAdmin && isBaseApp}
          onClose={() => setMobileMenuVisible(false)}
        />
      )}
    </div>
  );
}
