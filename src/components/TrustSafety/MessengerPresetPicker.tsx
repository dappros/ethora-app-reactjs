import { useId } from 'react';
import { useTranslation } from '../../i18n/useTranslation';
import { MESSENGER_PRESET_NAMES, MessengerPreset } from '../../utils/trustSafety';

export function MessengerPresetPicker({ value, onChange }: { value: MessengerPreset; onChange: (p: MessengerPreset) => void }) {
  const { t } = useTranslation();
  const name = useId();
  return (
    <fieldset data-testid="messenger-preset">
      <legend className="text-sm font-medium">{t('onboarding.messenger.presetLabel')}</legend>
      <p className="mt-1 text-xs text-gray-500">{t('onboarding.messenger.presetHint')}</p>
      <div className="mt-2 grid gap-2 sm:grid-cols-2">
        {MESSENGER_PRESET_NAMES.map((p) => (
          <label key={p} className={`cursor-pointer rounded-xl border p-3 text-sm ${value === p ? 'border-brand-500 bg-brand-50 ring-1 ring-brand-500' : 'border-gray-200 bg-white'}`}>
            <input type="radio" name={name} className="sr-only" checked={value === p} onChange={() => onChange(p)} />
            <span className="block font-semibold">{t(`onboarding.messenger.preset.${p}`)}</span>
            <span className="mt-1 block text-gray-600">{t(`onboarding.messenger.preset.${p}Desc`)}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
