import { Settings } from 'luxon';
import { isRtlLanguage } from '../constants/languageOptionsConstants';

// The locale for dates and numbers, kept in step with the interface language.
// store/appStore.ts calls applyUiLocale on start and on every language change.
let current: string | undefined;

// While the browser speaks the chosen language its own regional format wins
// ('en-GB' dates for a British browser, although our English is 'en-CA').
function pickDateLocale(uiLocale: string): string {
  const browser = (typeof navigator !== 'undefined' && navigator.language) || '';
  const base = (tag: string) => tag.split('-')[0].toLowerCase();
  return base(browser) === base(uiLocale) ? browser : uiLocale;
}

export function applyUiLocale(uiLocale: string): void {
  current = pickDateLocale(uiLocale);
  Settings.defaultLocale = current;
  // Screen readers, hyphenation, and capitals in CSS (Turkish i -> İ).
  if (typeof document !== 'undefined') {
    document.documentElement.lang = uiLocale;
    document.documentElement.dir = isRtlLanguage(uiLocale) ? 'rtl' : 'ltr';
  }
}

/** Pass to toLocaleString / toLocaleDateString. */
export function dateLocale(): string | undefined {
  return current;
}

// Day, month and year in the order the language writes them; day first elsewhere.
const DAY_FORMATS: Record<string, string> = {
  zh: "yyyy'年'M'月'd'日'",
  ja: "yyyy'年'M'月'd'日'",
  ko: "yyyy'년' M'월' d'일'",
  vi: "d 'thg' M, yyyy",
};

/** A luxon format for a date; `rest` is what follows it, such as ' t' for the time. */
export function dayFormat(rest = ''): string {
  return (DAY_FORMATS[(current ?? '').split('-')[0]] ?? 'dd LLL yyyy') + rest;
}
