import { useRef, useState } from 'react';
import { CommunityForum, Survey, SurveyBody, SurveyKind } from '../../communityApi';
import { useTranslation } from '../../i18n/useTranslation';
import { SwitchRow } from '../AIWidget/appearance/Fields';
import { field, labelClass, primary, secondary } from './ReviewQueue';

const KINDS: SurveyKind[] = ['single', 'multiple', 'rating', 'text'];
const MAX_QUESTIONS = 20;
const MAX_OPTIONS = 10;

type Option = { key: number; text: string };
type Question = { key: number; kind: SurveyKind; text: string; required: boolean; options: Option[] };

const hasOptions = (kind: SurveyKind) => kind === 'single' || kind === 'multiple';

// A date as <input type="datetime-local"> wants it, in the reader's time zone.
const toLocal = (iso: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};
const fromLocal = (v: string) => (v ? new Date(v).toISOString() : null);

const small = 'grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-100 disabled:opacity-30';

interface Props {
  // null: a new survey.
  survey: Survey | null;
  forums: CommunityForum[];
  busy: boolean;
  onSave: (body: SurveyBody, publish: boolean) => void;
  onCancel: () => void;
}

export function SurveyForm({ survey, forums, busy, onSave, onCancel }: Props) {
  const { t } = useTranslation();
  const next = useRef(0);
  const key = () => next.current++;
  const option = (text = ''): Option => ({ key: key(), text });
  const blank = (): Question => ({ key: key(), kind: 'single', text: '', required: true, options: [option(), option()] });

  const [title, setTitle] = useState(survey?.title || '');
  const [intro, setIntro] = useState(survey?.intro || '');
  const [anonymous, setAnonymous] = useState(survey ? survey.anonymous : true);
  const [forumNumber, setForumNumber] = useState<number | null>(survey?.forumNumber ?? null);
  const [opensAt, setOpensAt] = useState(toLocal(survey?.opensAt || null));
  const [closesAt, setClosesAt] = useState(toLocal(survey?.closesAt || null));
  const [questions, setQuestions] = useState<Question[]>(() => (survey ? survey.questions.map((q) => ({ key: key(), kind: q.kind, text: q.text, required: q.required, options: q.options.map((o) => option(o.text)) })) : [blank()]));
  // What was just added gets the focus.
  const [added, setAdded] = useState<number | null>(null);
  const draft = !survey || survey.status === 'draft';

  const change = (k: number, patch: Partial<Question>) => setQuestions((list) => list.map((q) => (q.key === k ? { ...q, ...patch } : q)));
  const addQuestion = () => {
    const q = blank();
    setAdded(q.key);
    setQuestions((list) => [...list, q]);
  };
  const move = (i: number, by: 1 | -1) =>
    setQuestions((list) => {
      const out = list.slice();
      [out[i], out[i + by]] = [out[i + by], out[i]];
      return out;
    });
  const setKind = (q: Question, kind: SurveyKind) => change(q.key, { kind, options: hasOptions(kind) && q.options.length < 2 ? [option(), option()] : q.options });
  const addOption = (q: Question) => {
    if (q.options.length >= MAX_OPTIONS) return;
    const o = option();
    setAdded(o.key);
    change(q.key, { options: [...q.options, o] });
  };

  const submit = (publish: boolean) => {
    const texts = { title: title.trim(), intro: intro.trim(), opensAt: fromLocal(opensAt), closesAt: fromLocal(closesAt) };
    onSave(
      draft
        ? { ...texts, anonymous, forumNumber, questions: questions.map((q) => ({ kind: q.kind, text: q.text, required: q.required, options: hasOptions(q.kind) ? q.options.map((o) => o.text) : [] })) }
        : texts,
      publish
    );
  };

  return (
    <form
      className="grid max-w-[760px] gap-6"
      data-testid="survey-form"
      onSubmit={(e) => {
        e.preventDefault();
        submit((e.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'publish');
      }}
    >
      <label>
        <span className={labelClass}>{t('community.sv.title')}</span>
        <input className={field} required minLength={3} maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} />
      </label>
      <label>
        <span className={labelClass}>{t('community.sv.intro')}</span>
        <textarea className={field} rows={2} maxLength={600} value={intro} onChange={(e) => setIntro(e.target.value)} />
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label>
          <span className={labelClass}>{t('community.sv.opensAt')}</span>
          <input className={field} type="datetime-local" value={opensAt} onChange={(e) => setOpensAt(e.target.value)} />
        </label>
        <label>
          <span className={labelClass}>{t('community.sv.closesAt')}</span>
          <input className={field} type="datetime-local" min={opensAt || undefined} value={closesAt} onChange={(e) => setClosesAt(e.target.value)} />
        </label>
        <p className="text-sm text-gray-500 sm:col-span-2">{t('community.sv.dates.hint')}</p>
      </div>

      {draft ? (
        <>
          <label>
            <span className={labelClass}>{t('community.sv.target')}</span>
            <select className={field} value={forumNumber ?? ''} onChange={(e) => setForumNumber(e.target.value ? Number(e.target.value) : null)}>
              <option value="">{t('community.sv.target.all')}</option>
              {forums.map((f) => <option key={f.number} value={f.number}>{f.title}</option>)}
            </select>
          </label>
          <SwitchRow label={t('community.sv.anonymous')} description={t(anonymous ? 'community.sv.anonymous.on' : 'community.sv.anonymous.off')} checked={anonymous} onChange={setAnonymous} />

          <section className="grid gap-4">
            <h3 className="text-xl font-semibold">{t('community.sv.questions')}</h3>
            {questions.map((q, i) => {
              const name = t('community.sv.question').replace('{n}', String(i + 1));
              return (
                <fieldset key={q.key} className="grid min-w-0 gap-3 rounded-2xl border border-gray-200 p-4">
                  <legend className="sr-only">{name}</legend>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="mr-auto text-sm font-semibold text-gray-500" aria-hidden="true">{name}</span>
                    <select className={`${field} !w-auto`} aria-label={t('community.sv.kind')} value={q.kind} onChange={(e) => setKind(q, e.target.value as SurveyKind)}>
                      {KINDS.map((k) => <option key={k} value={k}>{t(`community.sv.kind.${k}`)}</option>)}
                    </select>
                    <span className="flex gap-2">
                      <button type="button" className={small} disabled={i === 0} aria-label={t('community.sv.up')} title={t('community.sv.up')} onClick={() => move(i, -1)}>↑</button>
                      <button type="button" className={small} disabled={i === questions.length - 1} aria-label={t('community.sv.down')} title={t('community.sv.down')} onClick={() => move(i, 1)}>↓</button>
                      <button type="button" className={small} disabled={questions.length === 1} aria-label={t('community.sv.removeQuestion')} title={t('community.sv.removeQuestion')} onClick={() => setQuestions((list) => list.filter((x) => x.key !== q.key))}>×</button>
                    </span>
                  </div>
                  <input className={field} required maxLength={300} autoFocus={added === q.key} placeholder={t('community.sv.question.text')} aria-label={t('community.sv.question.text')} value={q.text} onChange={(e) => change(q.key, { text: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault(); }} />
                  {hasOptions(q.kind) && (
                    <div className="grid gap-2">
                      {q.options.map((o, n) => {
                        const label = t('community.sv.option').replace('{n}', String(n + 1));
                        return (
                          <div key={o.key} className="flex items-center gap-2">
                            <span className={`h-4 w-4 shrink-0 border border-gray-300 ${q.kind === 'single' ? 'rounded-full' : 'rounded'}`} aria-hidden="true" />
                            <input
                              className={field}
                              required
                              maxLength={200}
                              autoFocus={added === o.key}
                              placeholder={label}
                              aria-label={label}
                              value={o.text}
                              onChange={(e) => change(q.key, { options: q.options.map((x) => (x.key === o.key ? { ...x, text: e.target.value } : x)) })}
                              onKeyDown={(e) => {
                                if (e.key !== 'Enter') return;
                                e.preventDefault();
                                addOption(q);
                              }}
                            />
                            <button type="button" className={small} disabled={q.options.length <= 2} aria-label={t('community.sv.removeOption')} title={t('community.sv.removeOption')} onClick={() => change(q.key, { options: q.options.filter((x) => x.key !== o.key) })}>×</button>
                          </div>
                        );
                      })}
                      {q.options.length < MAX_OPTIONS && (
                        <button type="button" className="justify-self-start text-sm font-semibold text-brand-500 hover:underline" onClick={() => addOption(q)}>{t('community.sv.addOption')}</button>
                      )}
                    </div>
                  )}
                  {!hasOptions(q.kind) && <p className="text-sm text-gray-500">{t(`community.sv.kind.${q.kind}.hint`)}</p>}
                  <SwitchRow label={t('community.sv.required')} checked={q.required} onChange={(required) => change(q.key, { required })} />
                </fieldset>
              );
            })}
            {questions.length < MAX_QUESTIONS && (
              <button type="button" className={`${secondary} justify-self-start`} onClick={addQuestion}>{t('community.sv.addQuestion')}</button>
            )}
          </section>
        </>
      ) : (
        <section>
          <h3 className="mb-1 text-xl font-semibold">{t('community.sv.questions')}</h3>
          <p className="mb-2 text-sm text-gray-500">{t('community.sv.frozen')}</p>
          <ol className="list-decimal pl-5 text-sm">
            {survey.questions.map((q) => <li key={q.id}>{q.text}</li>)}
          </ol>
        </section>
      )}

      <div className="flex flex-wrap gap-2">
        {/* First, so that Enter in a field saves and does not publish. */}
        <button type="submit" value="save" className={draft ? secondary : primary} disabled={busy}>{t(draft ? 'community.sv.saveDraft' : 'community.save')}</button>
        {draft && <button type="submit" value="publish" className={primary} disabled={busy}>{t('community.sv.publish')}</button>}
        <button type="button" className={secondary} disabled={busy} onClick={onCancel}>{t('community.cancel')}</button>
      </div>
    </form>
  );
}
