import { Web3Provider } from '@ethersproject/providers';
import { Dialog, DialogContent, DialogTitle } from '@mui/material';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'react-toastify';
import { logSignup } from '../../hooks/withTracking';
import { httpWalletChallenge, httpWalletSignIn } from '../../http';
import { useAppStore } from '../../store/useAppStore';
import { markAgentsOnboarding } from '../../utils/agentsOnboarding';
import { finishLogin, MfaPending, mfaPendingFrom } from '../../utils/finishLogin';
import { ModelSuspensionNotice } from '../../models';
import { showSuspendedLogin } from '../../utils/suspension';
import { useTranslation } from '../../i18n/useTranslation';
import { walletSignInErrorKey } from '../../utils/walletSignInError';
import CustomButton from './Button';
import MfaStep from './Login/Steps/MfaStep';
import MetamaskIcon from './Icons/socials/metamaskIcon';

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
  const [busy, setBusy] = useState(false);
  // Only for pages that have no code step of their own (register).
  const [mfaPending, setMfaPending] = useState<MfaPending | null>(null);

  if (!config) return null;

  const tryLogin = async () => {
    if (!window.ethereum) {
      toast.info(t('authMetamaskButton.installFirst'));
      return;
    }

    setBusy(true);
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
        (onMfaRequired ?? setMfaPending)({ ...pending, method: 'metamask' });
        return;
      }
      if (!data?.user) throw new Error('No user in response');

      if (data.isNewUser) {
        toast.success(t('authMetamaskButton.registerSuccess'));
        logSignup('metamask', data.user._id);
        markAgentsOnboarding();
      }
      const outcome = await finishLogin(data, navigate, config, 'metamask');
      toast.success(t('authMetamaskButton.loginSuccess'));
      if (outcome === 'mfa-enrolment-required') {
        toast.info(t('authMfaStep.enrolmentRequiredToast'));
      }
    } catch (err: any) {
      if (showSuspendedLogin(err, navigate, onSuspended)) return;
      toast.error(t(walletSignInErrorKey(err.response?.data?.code)));
      console.error(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <CustomButton
        variant="outlined"
        aria-label="metamask"
        onClick={tryLogin}
        disabled={busy}
        loading={busy}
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

      {mfaPending && (
        <Dialog open onClose={() => setMfaPending(null)} maxWidth="xs" fullWidth>
          <DialogTitle>{t('authMfaStep.title')}</DialogTitle>
          {/* MfaStep's 320px minimum does not fit this dialog on a narrow phone. */}
          <DialogContent sx={{ '& > div': { minWidth: 0 } }}>
            <MfaStep
              pending={mfaPending}
              onBack={() => setMfaPending(null)}
              onSuspended={onSuspended}
            />
          </DialogContent>
        </Dialog>
      )}
    </>
  );
};
