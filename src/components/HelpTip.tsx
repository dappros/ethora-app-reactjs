import { Tooltip } from '@mui/material';
import { useTranslation } from '../i18n/useTranslation';
import { IconInfo } from './Icons/IconInfo';

// "What is this?" next to a setting. Opens on hover, keyboard focus and a tap
// (MUI waits for a long press on touch by default).
export function HelpTip({ text }: { text: string }) {
  const { t } = useTranslation();
  return (
    <Tooltip title={text} arrow enterTouchDelay={0} leaveTouchDelay={8000}>
      <button type="button" aria-label={t('appGuide.whatIsThis')} className="inline-flex size-6 items-center justify-center rounded-full align-middle hover:bg-gray-100">
        <IconInfo />
      </button>
    </Tooltip>
  );
}
