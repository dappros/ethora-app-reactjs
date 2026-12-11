import { useEffect, useState } from 'react';
import { toast } from 'react-toastify';
import { CommunityChoices, CommunitySettings, FeedWeights, HarvestMode, communityApi } from '../../communityApi';
import { useTranslation } from '../../i18n/useTranslation';
import { apiError } from '../../utils/apiError';
import { field, labelClass, primary } from './ReviewQueue';

const WEIGHTS: (keyof FeedWeights)[] = ['member', 'subject', 'recency', 'popularity'];
const MODES: HarvestMode[] = ['off', 'review', 'auto'];

function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" className="h-4 w-4" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );
}

function Mode({ name, legend, hint, value, onChange }: { name: string; legend: string; hint: string; value: HarvestMode; onChange: (v: HarvestMode) => void }) {
  const { t } = useTranslation();
  return (
    <fieldset>
      <legend className={labelClass}>{legend}</legend>
      <p className="mb-2 text-sm text-gray-600">{hint}</p>
      <div className="flex flex-wrap gap-4">
        {MODES.map((m) => (
          <label key={m} className="flex items-center gap-2 text-sm">
            <input type="radio" name={name} checked={value === m} onChange={() => onChange(m)} />
            {t(`community.set.mode.${m}`)}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function CommunitySettingsForm({ appId, settings, onSaved }: { appId: string; settings: CommunitySettings; onSaved: (s: CommunitySettings) => void }) {
  const { t } = useTranslation();
  const [s, setS] = useState(settings);
  const [choices, setChoices] = useState<CommunityChoices | null>(null);
  const [saving, setSaving] = useState(false);
  const set = (patch: Partial<CommunitySettings>) => setS((prev) => ({ ...prev, ...patch }));

  useEffect(() => {
    communityApi.choices(appId).then(setChoices).catch((e) => toast.error(apiError(e).message));
  }, [appId]);

  const save = async () => {
    setSaving(true);
    try {
      const { enabled, title, intro, publicChats, assistantChats, sourceRooms, answerAgentId, answerDelaySec, transcriptsIndexed, pagesIndexed, feedWeights, showHarvestAuthors } = s;
      onSaved(await communityApi.saveSettings(appId, { enabled, title, intro, publicChats, assistantChats, sourceRooms, answerAgentId, answerDelaySec, transcriptsIndexed, pagesIndexed, feedWeights, showHarvestAuthors }));
      toast.success(t('community.saved'));
    } catch (e) {
      toast.error(apiError(e).message);
    } finally {
      setSaving(false);
    }
  };

  const agent = choices?.agents.find((a) => a.id === s.answerAgentId);

  return (
    <form className="grid max-w-[760px] gap-6" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <Check label={t('community.set.enabled')} checked={s.enabled} onChange={(enabled) => set({ enabled })} />
      <label>
        <span className={labelClass}>{t('community.set.name')}</span>
        <input className={field} maxLength={120} value={s.title} onChange={(e) => set({ title: e.target.value })} />
      </label>
      <label>
        <span className={labelClass}>{t('community.set.intro')}</span>
        <textarea className={field} rows={2} maxLength={600} value={s.intro} onChange={(e) => set({ intro: e.target.value })} />
      </label>

      <Mode name="publicChats" legend={t('community.set.public')} hint={t('community.set.public.hint')} value={s.publicChats} onChange={(publicChats) => set({ publicChats })} />
      <fieldset>
        <legend className={labelClass}>{t('community.set.rooms')}</legend>
        <p className="mb-2 text-sm text-gray-600">{t('community.set.roomsNever')}</p>
        {choices && !choices.rooms.length && <p className="text-sm">{t('community.set.noRooms')}</p>}
        <div className="mb-3">
          <Check label={t('community.set.showAuthors')} checked={s.showHarvestAuthors} onChange={(showHarvestAuthors) => set({ showHarvestAuthors })} />
          <p className="mt-1 text-sm text-gray-600">{t('community.set.showAuthors.hint')}</p>
        </div>
        <div className="grid max-h-56 gap-2 overflow-y-auto">
          {choices?.rooms.map((r) => (
            <Check
              key={r.name}
              label={r.title}
              checked={s.sourceRooms.includes(r.name)}
              onChange={(on) => set({ sourceRooms: on ? [...s.sourceRooms, r.name] : s.sourceRooms.filter((x) => x !== r.name) })}
            />
          ))}
        </div>
      </fieldset>
      <Mode
        name="assistantChats"
        legend={t('community.set.assistant')}
        hint={t('community.set.assistant.hint')}
        value={s.assistantChats}
        onChange={(assistantChats) => {
          if (assistantChats === 'auto' && !window.confirm(t('community.set.confirmAuto'))) return;
          set({ assistantChats });
        }}
      />

      <div className="grid gap-4 sm:grid-cols-2">
        <label>
          <span className={labelClass}>{t('community.set.agent')}</span>
          <select className={field} value={s.answerAgentId || ''} onChange={(e) => set({ answerAgentId: e.target.value || null })}>
            <option value="">{t('community.set.noAgent')}</option>
            {choices?.agents.map((a) => (
              <option key={a.id} value={a.id}>{a.name}</option>
            ))}
          </select>
          <span className="mt-1 block text-sm text-gray-600">{t(agent?.tagged ? 'community.set.agentTagged' : 'community.set.agent.hint')}</span>
        </label>
        <label>
          <span className={labelClass}>{t('community.set.delay')}</span>
          <input className={field} type="number" min={5} max={86400} value={s.answerDelaySec} onChange={(e) => set({ answerDelaySec: Number(e.target.value) })} />
        </label>
      </div>
      <fieldset>
        <legend className={labelClass}>{t('community.set.feed')}</legend>
        <p className="mb-2 text-sm text-gray-600">{t('community.set.feed.hint')}</p>
        <div className="grid gap-2">
          {WEIGHTS.map((w) => (
            <label key={w} className="grid grid-cols-[minmax(0,1fr)_140px_2.5rem] items-center gap-3 text-sm">
              {t(`community.set.feed.${w}`)}
              <input type="range" min={0} max={3} step={0.5} value={s.feedWeights[w]} onChange={(e) => set({ feedWeights: { ...s.feedWeights, [w]: Number(e.target.value) } })} />
              <span aria-hidden="true" className="text-right tabular-nums">{s.feedWeights[w]}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <Check label={t('community.set.pagesIndexed')} checked={s.pagesIndexed} onChange={(pagesIndexed) => set({ pagesIndexed })} />
      <Check label={t('community.set.transcripts')} checked={s.transcriptsIndexed} onChange={(transcriptsIndexed) => set({ transcriptsIndexed })} />
      <div>
        <button type="submit" className={primary} disabled={saving}>{t('community.save')}</button>
      </div>
    </form>
  );
}
