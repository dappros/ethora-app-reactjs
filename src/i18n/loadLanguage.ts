import { toBaseLanguage } from '../constants/languageOptionsConstants';
import { translations } from './translations';

// One file per language with the app's own dictionary. The chat's captions ship
// with @ethora/chat-component.
interface LocaleFile {
  ui: Record<string, string>;
}

const files = import.meta.glob<LocaleFile>('./locales/*.json', { import: 'default' });

/**
 * Make a language ready for t(). Resolves at once for a bundled or already
 * loaded one; rejects when the download fails, so the caller can stay on the
 * current language.
 */
export async function loadLanguage(locale: string): Promise<void> {
  const language = toBaseLanguage(locale);
  if (translations[language]) return;
  const load = files[`./locales/${language}.json`];
  if (!load) throw new Error(`No dictionary for ${language}`);
  const file = await load();
  translations[language] = file.ui;
}
