import cn from 'classnames';
import { useTranslation } from '../i18n/useTranslation';
import { hostedAppUrl } from '../utils/appHost';
import { HelpTip } from './HelpTip';

interface Props {
  domainName?: string;
  secondary?: boolean;
}

export function OpenAppLink({ domainName, secondary = false }: Props) {
  const { t } = useTranslation();
  if (!domainName) return null;
  const url = hostedAppUrl(domainName);
  return (
    <span className="inline-flex shrink-0 items-center gap-1">
      <a
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        title={t('appGuide.openAppHint').replace('{url}', url)}
        data-testid="open-app"
        className={cn(
          'inline-flex min-h-9 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-3 text-sm font-semibold',
          secondary
            ? 'border border-gray-300 bg-white text-gray-800'
            : 'bg-brand-500 text-white hover:bg-brand-darker'
        )}
      >
        {t('appGuide.openApp')}
        <span aria-hidden="true">↗</span>
      </a>
      <HelpTip text={t('appGuide.openAppSignUp')} />
    </span>
  );
}
