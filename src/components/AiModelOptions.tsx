// Ethora.com platform, copyright: Dappros Ltd (c) 2026, all rights reserved
//
// <option>s for an AI model <select>, grouped by provider, with tier and
// price; models the App's plan does not allow are disabled. Used by App
// settings > AI models and by the agent model picker.
import { AiModelOption } from '../http';
import { useTranslation } from '../i18n/useTranslation';

const PROVIDER_ORDER: AiModelOption['provider'][] = ['openai', 'anthropic', 'bedrock', 'extra', 'custom'];

function price(n: number): string {
  if (!n) return '$0';
  return n < 1 ? `$${n.toFixed(2)}` : `$${n % 1 ? n.toFixed(2) : n}`;
}

function modelOptionLabel(m: AiModelOption, t: (k: string) => string): string {
  const cost = m.provider === 'custom' || m.provider === 'extra' ? '' : ` · ${price(m.inputPrice)} / ${price(m.outputPrice)}`;
  const tier = t(`aiModels.tier.${m.tier}`);
  const locked = m.available ? '' : ` · ${t('aiModels.paidPlansOnly')}`;
  return `${m.label} (${tier}${cost})${locked}`;
}

// Options grouped by provider, for a <select>.
export function ModelOptions({ models }: { models: AiModelOption[] }) {
  const { t } = useTranslation();
  const groups = PROVIDER_ORDER.map((p) => ({ provider: p, items: models.filter((m) => m.provider === p) })).filter((g) => g.items.length);
  return (
    <>
      {groups.map((g) => (
        <optgroup key={g.provider} label={t(`aiModels.provider.${g.provider}`)}>
          {g.items.map((m) => (
            <option key={m.ref} value={m.ref} disabled={!m.available}>
              {modelOptionLabel(m, t)}
            </option>
          ))}
        </optgroup>
      ))}
    </>
  );
}

