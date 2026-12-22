import {
  Listbox,
  ListboxButton,
  ListboxOption,
  ListboxOptions,
} from '@headlessui/react';
import LanguageOutlinedIcon from '@mui/icons-material/LanguageOutlined';
import cn from 'classnames';
import { toast } from 'react-toastify';
import { LanguageLoadError, actionSetUiLanguage } from '../actions';
import { UiLocale, resolveAvailableLanguages } from '../constants/languageOptionsConstants';
import { useTranslation } from '../i18n/useTranslation';
import { useAppStore } from '../store/useAppStore';

interface Props {
  className?: string;
  /** The same heights as ThemeToggle, which it stands next to. */
  size?: 'sm' | 'md';
}

// The interface-language switch at the top of the app: next to the page title,
// in the phone header and on the signed-out screens. Offers the same languages as the
// picker in Profile. Signed in, the choice is saved to the user's profile;
// signed out, it stays in this browser.
export function LanguageSwitcher({ className, size = 'sm' }: Props) {
  const { t, language, locale } = useTranslation();
  const availableLanguages = useAppStore((s) => s.availableLanguages);
  const options = resolveAvailableLanguages(availableLanguages);

  // Nothing to choose on a single-language install.
  if (options.length <= 1) return null;

  // Two things can fail: downloading the language (nothing changes) and saving
  // the choice to the profile (the interface has switched already).
  const onChange = async (code: UiLocale) => {
    if (code === locale) return;
    try {
      await actionSetUiLanguage(code);
    } catch (e) {
      console.error('[LanguageSwitcher] failed to change the language', e);
      toast.error(t(e instanceof LanguageLoadError ? 'uiLabels.languageLoadFailed' : 'language.saveFailedToast'));
    }
  };

  const currentName = options.find((o) => o.id === locale)?.name ?? language;

  return (
    <Listbox value={locale} onChange={onChange}>
      <ListboxButton
        data-testid="language-switcher"
        aria-label={`${t('language.select')}: ${currentName}`}
        title={`${t('language.select')}: ${currentName}`}
        className={cn(
          'shrink-0 flex items-center justify-center gap-1 rounded-xl border border-brand-500 px-2 font-sans text-xs font-semibold hover:bg-brand-hover',
          'data-[open]:bg-brand-500 data-[open]:text-white focus:outline-none data-[focus]:ring-2 data-[focus]:ring-brand-500',
          size === 'sm' ? 'h-[32px]' : 'h-[42px]',
          className
        )}
      >
        <LanguageOutlinedIcon sx={{ fontSize: size === 'sm' ? 18 : 20 }} />
        {/* The code is a tag, not a word: keep Turkish casing rules off it. */}
        <span translate="no" lang="en">{language.toUpperCase()}</span>
      </ListboxButton>
      <ListboxOptions
        anchor={{ to: 'bottom end', gap: 4, padding: 8 }}
        className="z-50 min-w-[140px] rounded-xl border border-gray-200 bg-white p-1 shadow-lg focus:outline-none"
      >
        {options.map((option) => (
          <ListboxOption
            key={option.id}
            value={option.id}
            lang={option.id}
            translate="no"
            className="cursor-pointer rounded-lg px-3 py-2 font-sans text-sm data-[focus]:bg-brand-hover data-[selected]:font-semibold data-[selected]:text-brand-500"
          >
            {option.name}
          </ListboxOption>
        ))}
      </ListboxOptions>
    </Listbox>
  );
}
