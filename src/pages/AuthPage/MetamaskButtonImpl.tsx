import { Web3Provider } from '@ethersproject/providers';
import { useNavigate } from 'react-router-dom';
import { toast } from 'react-toastify';
import { actionAfterLogin } from '../../actions';
import { logLogin, logSignup } from '../../hooks/withTracking';
import { httpWalletChallenge, httpWalletSignIn } from '../../http';
import { useAppStore } from '../../store/useAppStore';
import { isAgentsOnboarding, markAgentsOnboarding } from '../../utils/agentsOnboarding';
import { navigateToUserPage } from '../../utils/navigateToUserPage';
import { MfaPending, mfaPendingFrom } from '../../utils/finishLogin';
import { ModelSuspensionNotice } from '../../models';
import { showSuspendedLogin } from '../../utils/suspension';
import { useTranslation } from '../../i18n/useTranslation';
import { walletSignInErrorKey } from '../../utils/walletSignInError';
import CustomButton from './Button';
import MetamaskIcon from './Icons/socials/metamaskIcon';

import { env } from '../../config/env';
const ROOT_DOMAIN = String(env.VITE_ROOT_DOMAIN || '').trim();
function setEthoraUserCookie(value: string) {
  const domainPart =
    ROOT_DOMAIN && ROOT_DOMAIN !== 'localhost' ? `; domain=.${ROOT_DOMAIN}` : '';
  document.cookie = `ethora_user=${value}; path=/${domainPart}; secure; samesite=lax; max-age=604800`;
}

declare global {
  interface Window {
    ethereum?: any;
  }
}

export interface MetamaskButtonProps {
  utm?: string | null;
  onMfaRequired?: (pending: MfaPending) => void;
  onSuspended?: (notice: ModelSuspensionNotice) => void;
}

export const MetamaskButton = ({ utm, onMfaRequired, onSuspended }: MetamaskButtonProps) => {
  const config = useAppStore((s) => s.currentApp);

  const navigate = useNavigate();
  const { t } = useTranslation();

  if (!config) return null;

  const actionAfterMetamask = async (data: any) => {
    logLogin('metamask', data.user._id);
    await actionAfterLogin(data);

    toast.success(t('authMetamaskButton.loginSuccess'));

    setEthoraUserCookie('accregred');

    if (config?.afterLoginPage || isAgentsOnboarding()) {
      navigateToUserPage(navigate, config?.afterLoginPage as string);
    }
  };

  const tryLogin = async () => {
    if (!window.ethereum) {
      toast.info(t('authMetamaskButton.installFirst'));
      return;
    }

    try {
      await window.ethereum.request({ method: 'eth_requestAccounts' });
      const signer = new Web3Provider(window.ethereum).getSigner();
      const walletAddress = await signer.getAddress();

      const { message } = (await httpWalletChallenge(walletAddress)).data;
      const signature = await signer.signMessage(message);
      const { data } = await httpWalletSignIn({
        walletAddress,
        message,
        signature,
        utm: utm || '',
      });

      const pending = mfaPendingFrom(data);
      if (pending) {
        if (onMfaRequired) onMfaRequired(pending);
        else toast.error(t('authMfaStep.unsupported'));
        return;
      }
      if (!data?.user) throw new Error('No user in response');

      if (data.isNewUser) {
        toast.success(t('authMetamaskButton.registerSuccess'));
        logSignup('metamask', data.user._id);
        markAgentsOnboarding();
      }
      await actionAfterMetamask(data);
    } catch (err: any) {
      if (showSuspendedLogin(err, navigate, onSuspended)) return;
      toast.error(t(walletSignInErrorKey(err.response?.data?.code)));
      console.error(err);
    }
  };

  return (
    <CustomButton
      variant="outlined"
      aria-label="metamask"
      onClick={tryLogin}
      style={{
        backgroundColor: config?.primaryColor || '#0052CD',
        borderColor: '#0052CD',
        color: 'white',
      }}
    >
      <MetamaskIcon />
      {config?.signonOptions.length < 8 &&
        t('authMetamaskButton.continueLabel')}
    </CustomButton>
  );
};
