import { Dialog, DialogPanel } from '@headlessui/react';

import { useEffect } from 'react';
import { NavLink } from 'react-router-dom';
import { useSectionLink } from '../../hooks/useSectionMemory';
import classNames from 'classnames';
import { IconAccount } from '../Icons/IconAccount';
import { IconAdmin } from '../Icons/IconAdmin';
import { IconAgents } from '../Icons/IconAgents';
import { IconBilling } from '../Icons/IconBilling';
import { IconChat } from '../Icons/IconChat';
import { IconClose } from '../Icons/IconClose';
import { IconHelp } from '../Icons/IconHelp';
import { useTranslation } from '../../i18n/useTranslation';
import { isBaseAppHost } from '../../utils/appHost';
import { useAppStore } from '../../store/useAppStore';
import { UnreadBadge } from '../UnreadBadge';
import './MobileMenuModal.scss';

import { env } from '../../config/env';
import { useLicenseStatus } from '../../hooks/useLicenseStatus';
interface Props {
  isAdmin?: boolean;
  onClose: () => void;
}


export function MobileMenuModal({ onClose, isAdmin }: Props) {
  const appsLink = useSectionLink('apps');
  const agentsLink = useSectionLink('agents');
  const { t } = useTranslation();
  const aiEnabled = env.VITE_AI_FEATURE_ENABLED === 'true';
  // The server's admin can turn agents off for everyone (Server settings > AI).
  const { status: licenseStatus } = useLicenseStatus();
  const agentsOff = licenseStatus?.operator?.aiAgents === false;
  const isBaseApp = isBaseAppHost();
  const billingEnabled = useAppStore((s) => s.billingEnabled);
  const showBilling = isBaseApp && billingEnabled;

  useEffect(() => {
    function onResize() {
      onClose();
    }
    window.addEventListener('resize', onResize);

    return () => {
      window.removeEventListener('resize', onResize);
    };
  }, []);

  const itemBase =
    'group flex p-[12px] aria-[current=page]:bg-brand-150 rounded-xl items-center';
  const labelBase = 'ml-2 group-aria-[current=page]:text-brand-500';

  return (
    <Dialog
      className="fixed inset-x-0 bottom-0 top-[var(--browser-bar)] bg-black/30 flex z-50 justify-start items-stretch "
      open={true}
      onClose={() => onClose()}
    >
      <DialogPanel className="bg-white relative rounded-r-xl p-4 w-8/12 flex flex-col justify-between">
        <button className="absolute top-[24px] left-[16px]" onClick={onClose}>
          <IconClose />
        </button>
        <div className="mt-[72px]">
          {isAdmin && (
            <NavLink to={appsLink.to} state={appsLink.state} onClick={onClose} className={itemBase}>
              <IconAdmin />
              <span className={labelBase}>{t('nav.apps')}</span>
            </NavLink>
          )}
          <NavLink to="/app/chat" onClick={onClose} className={itemBase}>
            <IconChat />
            <span className={labelBase}>{t('nav.chats')}</span>
            <UnreadBadge className="ml-2" />
          </NavLink>
          {isAdmin && !agentsOff && (
            <NavLink
              to={agentsLink.to}
              state={agentsLink.state}
              onClick={onClose}
              title={
                aiEnabled
                  ? undefined
                  : 'AI features are not enabled in this deployment'
              }
              className={classNames(itemBase, {
                'cursor-not-allowed pointer-events-none opacity-50': !aiEnabled,
              })}
            >
              <IconAgents />
              <span className={labelBase}>{t('nav.agents')}</span>
            </NavLink>
          )}
          {isAdmin && showBilling && (
            <NavLink
              to="/app/admin/billing"
              onClick={onClose}
              className={itemBase}
            >
              <IconBilling />
              <span className={labelBase}>{t('nav.billing')}</span>
            </NavLink>
          )}
          {isBaseApp && (
            <NavLink to="/app/help" onClick={onClose} className={itemBase}>
              <IconHelp />
              <span className={labelBase}>{t('nav.help')}</span>
            </NavLink>
          )}
        </div>
        <div className="">
          <NavLink
            to="/app/account"
            onClick={onClose}
            className="group flex p-[12px] aria-[current=page]:bg-brand-150 rounded-xl"
          >
            <IconAccount />
            <span className="ml-2 group-aria-[current=page]:text-brand-500 font-sans ">
              {t('nav.account')}
            </span>
          </NavLink>
        </div>
      </DialogPanel>
    </Dialog>
  );
}
