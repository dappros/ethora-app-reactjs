import { toBaseLanguage } from '../constants/languageOptionsConstants';
import { useAppStore } from '../store/useAppStore';
import { translations } from './translations';

/** One string in the given locale's language. */
export function translateTo(locale: string, key: string): string {
  return translations[toBaseLanguage(locale)]?.[key] ?? translations.en[key] ?? key;
}

/** One string in the current interface language, for code outside render. */
export function translate(key: string): string {
  return translateTo(useAppStore.getState().uiLanguage, key);
}
