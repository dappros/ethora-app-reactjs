import { Button } from '@mui/material';
import cn from 'classnames';
import { useState } from 'react';
import { ChatConfigRecord, ChatFeatureId, featureOfKey, hasChatFeature } from '../../lib/chatComponentConfig';
import { useTranslation } from '../../i18n/useTranslation';
import { ColorField } from '../AIWidget/appearance/ColorField';
import { Card, Segmented, SelectField, SwitchRow, TextField } from '../AIWidget/appearance/Fields';
import { getSwatches } from '../AIWidget/appearance/options';
import { useWidth } from '../AIWidget/appearance/useWidth';
import { ChatScreensPreview } from './ChatScreensPreview';

// Editor for the chat component's look and options, same layout as the AI
// Widget's "Customize appearance": tabs on the left, a live preview on the
// right, Save applies it to the web chat. Options the license does not cover
// stay visible but locked.

interface Props {
  config: ChatConfigRecord;
  onChange: (updates: ChatConfigRecord) => void;
  onSave: () => void;
  onReset: () => void;
  isDirty: boolean;
  saving: boolean;
  features: string[] | undefined;
  brandColor?: string | null;
  previewUrl?: string;
}

type TabId = 'style' | 'layout' | 'features';

const TWO_COLUMN_MIN_WIDTH = 880;
const FEATURE_SCHEDULE_URL = 'https://ethora.com/legal/feature-schedule';

// What the component renders while a key is unset (IConfig docs).
const DEFAULTS = {
  primary: '#0052cd',
  secondary: '#e7edf9',
  own: '#e7edf9',
  other: '#ffffff',
  input: '#ffffff',
};

const FONT_OPTIONS = [
  { value: 'Inter, sans-serif', label: 'Inter' },
  { value: 'Roboto, sans-serif', label: 'Roboto' },
  { value: 'Georgia, serif', label: 'Georgia' },
  { value: 'ui-monospace, monospace', label: 'Monospace' },
];

// Labels and hints: chatComponentPanel.row.<key> in the dictionary.
// Switches that turn a feature on (stored true).
const FEATURE_ROWS: string[] = [
  'botMessageAutoScroll',
  'customTypingIndicator.enabled',
  'blockMessageSendingWhenProcessing',
  'translates.enabled',
  'secondarySendButton.enabled',
  'clearStoreBeforeInit',
];

// Switches that hide a part of the UI (stored true = hidden), shown inverted.
const LAYOUT_ROWS: string[] = [
  'disableHeader',
  'disableRooms',
  'disableNewChatButton',
  'disableRoomMenu',
  'disableUserCount',
  'disableMedia',
  'disableTypingIndicator',
  'disableProfilesInteractions',
];

function LockedHint() {
  const { t } = useTranslation();
  return (
    <a href={FEATURE_SCHEDULE_URL} target="_blank" rel="noopener noreferrer" className="text-xs text-brand-500 underline font-sans">
      {t('chatComponentPanel.upgrade')}
    </a>
  );
}

export function ChatComponentPanel({ config: c, onChange, onSave, onReset, isDirty, saving, features, brandColor, previewUrl }: Props) {
  const { t } = useTranslation();
  const fontOptions = [{ value: '', label: t('chatComponentPanel.font.default') }, ...FONT_OPTIONS];
  const [tab, setTab] = useState<TabId>('style');
  const [rootRef, rootWidth] = useWidth<HTMLDivElement>();
  const twoColumns = rootWidth >= TWO_COLUMN_MIN_WIDTH;
  const swatches = getSwatches(brandColor);

  const str = (key: string) => (typeof c[key] === 'string' ? (c[key] as string) : '');
  const flag = (key: string) => c[key] === true;
  const set = (key: string, value: string | boolean) => onChange({ [key]: value });

  const color = (key: string, label: string, fallback: string, hint?: string) => (
    <ColorField label={label} hint={hint} value={str(key)} fallback={fallback} swatches={swatches} onChange={(v) => set(key, v)} />
  );

  const styleTab = (
    <>
      <Card title={t('chatComponentPanel.theme')}>
        <div className="grid grid-cols-1 gap-3">
          <SelectField
            label={t('chatComponentPanel.colorScheme')}
            hint={t('chatComponentPanel.colorScheme.hint')}
            value={str('colorScheme')}
            onChange={(v) => set('colorScheme', v)}
            options={[
              { value: '', label: t('chatComponentPanel.colorScheme.light') },
              { value: 'dark', label: t('chatComponentPanel.colorScheme.dark') },
              { value: 'system', label: t('chatComponentPanel.colorScheme.system') },
            ]}
          />
          {color('colors.primary', t('chatComponentPanel.color.primary'), DEFAULTS.primary, t('chatComponentPanel.color.primary.hint'))}
          {color('colors.secondary', t('chatComponentPanel.color.secondary'), DEFAULTS.secondary)}
          {color('colors.icons', t('chatComponentPanel.color.icons'), DEFAULTS.primary)}
          {color('colors.iconsBg', t('chatComponentPanel.color.iconsBg'), DEFAULTS.secondary)}
        </div>
      </Card>
      <Card title={t('chatComponentPanel.messages')}>
        <div className="grid grid-cols-1 gap-3">
          {color('colors.ownMessageBackground', t('chatComponentPanel.color.own'), DEFAULTS.own)}
          {color('colors.otherMessageBackground', t('chatComponentPanel.color.other'), DEFAULTS.other)}
          {color('colors.inputBackground', t('chatComponentPanel.color.input'), DEFAULTS.input)}
          {color('backgroundChat.color', t('chatComponentPanel.color.background'), '#f5f7fb')}
        </div>
      </Card>
      <Card title={t('chatComponentPanel.typography')}>
        <div className="grid grid-cols-1 gap-3">
          <SelectField label={t('chatComponentPanel.font')} value={FONT_OPTIONS.some((o) => o.value === str('typography.fontFamily')) ? str('typography.fontFamily') : ''} onChange={(v) => set('typography.fontFamily', v)} options={fontOptions} />
          <TextField label={t('chatComponentPanel.textSize')} hint={t('chatComponentPanel.textSize.hint')} value={str('typography.fontSize')} placeholder="16" onChange={(v) => set('typography.fontSize', v)} maxLength={8} />
        </div>
      </Card>
    </>
  );

  const layoutTab = (
    <Card title={t('chatComponentPanel.layout.title')} description={t('chatComponentPanel.layout.description')}>
      <div className="flex flex-col gap-2">
        {LAYOUT_ROWS.map((key) => (
          <SwitchRow key={key} label={t(`chatComponentPanel.row.${key}`)} description={t(`chatComponentPanel.row.${key}.hint`)} checked={!flag(key)} onChange={(on) => set(key, !on)} />
        ))}
      </div>
    </Card>
  );

  const groups = (['ai', 'b2b', 'compliance'] as ChatFeatureId[]).map((g) => ({
    id: g,
    rows: FEATURE_ROWS.filter((key) => featureOfKey(key) === g),
  }));

  const featuresTab = (
    <>
      {groups.map((g) => {
        const unlocked = hasChatFeature(features, g.id);
        return (
          <Card key={g.id} title={t(`chatComponentPanel.group.${g.id}`)}>
            {!unlocked && (
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="text-xs text-gray-500 font-sans">{t('chatComponentPanel.locked')}</span>
                <LockedHint />
              </div>
            )}
            <div className="flex flex-col gap-2">
              {g.rows.map((key) => (
                <SwitchRow
                  key={key}
                  label={`${unlocked ? '' : '🔒 '}${t(`chatComponentPanel.row.${key}`)}`}
                  description={t(`chatComponentPanel.row.${key}.hint`)}
                  checked={unlocked && flag(key)}
                  disabled={!unlocked}
                  onChange={(on) => set(key, on)}
                />
              ))}
              {g.id === 'ai' && unlocked && flag('customTypingIndicator.enabled') && (
                <TextField label={t('chatComponentPanel.indicatorText')} value={str('customTypingIndicator.text')} placeholder="Thinking..." onChange={(v) => set('customTypingIndicator.text', v)} maxLength={80} />
              )}
            </div>
          </Card>
        );
      })}
    </>
  );

  return (
    <div ref={rootRef} className="w-full p-4">
      <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
        <p className="font-sans text-xs text-gray-500 max-w-xl flex-1 min-w-[16rem]">
          {t('chatComponentPanel.intro')}
        </p>
        <div className="flex items-center gap-2 shrink-0">
          {isDirty && (
            <span className="inline-flex items-center gap-1.5 text-xs text-gray-600 font-sans">
              <span className="size-2 rounded-full bg-amber-500" aria-hidden="true" />
              {t('chatComponentPanel.unsaved')}
            </span>
          )}
          <Button size="small" variant="text" onClick={onReset}>
            {t('chatComponentPanel.reset')}
          </Button>
          <Button size="small" variant="contained" onClick={onSave} disabled={!isDirty || saving}>
            {saving ? t('chatComponentPanel.saving') : t('chatComponentPanel.save')}
          </Button>
        </div>
      </div>

      <div className={cn('grid gap-6 items-start', twoColumns ? 'grid-cols-[minmax(300px,416px)_minmax(0,1fr)]' : 'grid-cols-1')}>
        <div className="flex flex-col gap-4 min-w-0">
          <Segmented<TabId>
            ariaLabel={t('chatComponentPanel.title')}
            value={tab}
            onChange={setTab}
            options={[
              { value: 'style', label: t('chatComponentPanel.tab.style') },
              { value: 'layout', label: t('chatComponentPanel.tab.layout') },
              { value: 'features', label: t('chatComponentPanel.tab.features') },
            ]}
          />
          {tab === 'style' && styleTab}
          {tab === 'layout' && layoutTab}
          {tab === 'features' && featuresTab}
        </div>
        <div className={cn(twoColumns && 'sticky top-4')}>
          <ChatScreensPreview config={c} features={features} brandColor={brandColor} url={previewUrl} />
        </div>
      </div>
    </div>
  );
}
