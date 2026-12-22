import type { UiLanguage, UiLanguageCode } from '../../constants/languageOptionsConstants';
import { adminCore } from './adminCore';
import { agentProducts } from './agentProducts';
import { aiWidget } from './aiWidget';
import { aiWidgetAppearance } from './aiWidgetAppearance';
import { appGuide } from './appGuide';
import { appSettings1 } from './appSettings1';
import { appSettings2 } from './appSettings2';
import { appWebhooks } from './appWebhooks';
import { aiModels } from './aiModels';
import { agentQuality } from './agentQuality';
import { authFlows } from './authFlows';
import { authShared } from './authShared';
import { callJoin } from './callJoin';
import { chatComponentPanel } from './chatComponentPanel';
import { common } from './common';
import { community } from './community';
import { evidence } from './evidence';
import { license } from './license';
import { miscComponents } from './miscComponents';
import { miscPages } from './miscPages';
import { modalsA } from './modalsA';
import { modalsB } from './modalsB';
import { modalsC } from './modalsC';
import { serverSettings } from './serverSettings';
import { settingsTutorial } from './settingsTutorial';
import { onboarding } from './onboarding';
import { tryDemo } from './tryDemo';
import { startProject } from './startProject';
import { trustSafety } from './trustSafety';
import { tsHub } from './tsHub';
import { tsIpBlocks } from './tsIpBlocks';
import { sharedComponents } from './sharedComponents';
import { uiLabels } from './uiLabels';
import { userSettings } from './userSettings';
import { userSuspension } from './userSuspension';
import { welcomeScreen } from './welcomeScreen';

// Merges every per-area dictionary into one flat lookup table keyed by
// locale. Keys are globally unique and namespaced by component/page (e.g.
// 'newAppModal.title'), NOT by the file they live in - the split into files
// is purely so different areas of the app can be worked on independently.
//
// To add an area: create a sibling file with the same shape as common.ts
// (`{ en: {...}, fr: {...}, es: {...} } satisfies Record<UiLanguageCode,
// Record<string, string>>`), import it, and add it to `dictionaries` below.
//
// Then add the same keys to every locales/*.json (tests/unit/i18nCoverage
// lists what is missing).
//
// NOTE: a later dictionary silently overwrites an earlier one on key
// collision. Keep keys namespaced per component to avoid that; the i18n
// verification script checks for cross-file duplicates.
const dictionaries = [
  common,
  community,
  adminCore,
  agentProducts,
  aiWidget,
  aiWidgetAppearance,
  appGuide,
  appSettings1,
  appSettings2,
  appWebhooks,
  aiModels,
  agentQuality,
  authFlows,
  authShared,
  callJoin,
  chatComponentPanel,
  license,
  miscComponents,
  miscPages,
  modalsA,
  modalsB,
  modalsC,
  serverSettings,
  settingsTutorial,
  startProject,
  onboarding,
  tryDemo,
  sharedComponents,
  uiLabels,
  userSettings,
  userSuspension,
  trustSafety,
  evidence,
  tsHub,
  tsIpBlocks,
  welcomeScreen,
] as const;

function mergeLocale(locale: UiLanguageCode): Record<string, string> {
  return Object.assign({}, ...dictionaries.map((d) => d[locale]));
}

// English, French and Spanish are part of the bundle. The other languages are
// added by ../loadLanguage.ts from ../locales/<language>.json when chosen.
export const translations: Partial<Record<UiLanguage, Record<string, string>>> &
  Record<UiLanguageCode, Record<string, string>> = {
  en: mergeLocale('en'),
  fr: mergeLocale('fr'),
  es: mergeLocale('es'),
};
