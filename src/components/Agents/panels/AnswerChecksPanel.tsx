import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'react-toastify';
import classNames from 'classnames';
import { AnswerCheckQuestion, AnswerChecks, AnswerCheckSuggestion, AnswerCheckVerdict, httpAnswerCheckSuggestions, httpGetAnswerChecks, httpRunAnswerChecks, httpSaveAnswerChecks } from '../../../http';
import { useTranslation } from '../../../i18n/useTranslation';
import { ModelAgent } from '../../../models';
import { apiError } from '../../../utils/apiError';
import { SimpleMarkdown } from '../../SimpleMarkdown';
import { dateLocale } from '../../../utils/dateLocale';

const fmtDateTime = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString(dateLocale(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';

const VERDICT_STYLE: Record<AnswerCheckVerdict, string> = {
  pass: 'bg-green-50 text-green-700',
  partial: 'bg-amber-50 text-amber-800',
  fail: 'bg-red-50 text-red-700',
  error: 'bg-gray-100 text-gray-600',
};

const POLL_MS = 8000;

// Test questions with the answer the owner expects. Each run asks the agent
// every question, the way the Try it tab does, and grades the answers; runs
// happen on demand and every night (paid plans where plans apply). The trend
// shows when a change to instructions, knowledge or model made answers worse.
export const AnswerChecksPanel: React.FC<{ agent: ModelAgent; isDisabled?: boolean }> = ({ agent, isDisabled = false }) => {
  const { t } = useTranslation();
  const [data, setData] = useState<AnswerChecks | null>(null);
  const [questions, setQuestions] = useState<AnswerCheckQuestion[]>([]);
  const [nightly, setNightly] = useState(true);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [starting, setStarting] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Answered community topics to add as checks (only when the App has a community).
  const [suggestions, setSuggestions] = useState<AnswerCheckSuggestion[]>([]);

  const load = useCallback(
    async (keepEdits = false) => {
      try {
        const r = await httpGetAnswerChecks(agent.id);
        setData(r.data);
        if (!keepEdits) {
          setQuestions(r.data.questions.length ? r.data.questions : [{ question: '', expect: '' }]);
          setNightly(r.data.nightly);
          setDirty(false);
        }
      } catch (e) {
        toast.error(`${t('agentQuality.loadFailed')} ${apiError(e).message}`);
      }
    },
    [agent.id, t],
  );

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    httpAnswerCheckSuggestions(agent.id)
      .then((r) => setSuggestions(r.data.items || []))
      .catch(() => setSuggestions([]));
  }, [agent.id, data?.questions?.length]);

  // While a run is queued or running, look again every few seconds.
  const running = Boolean(data?.runRequestedAt) || Boolean(data?.runs?.[0] && !data.runs[0].finishedAt);
  useEffect(() => {
    if (!running) return;
    timer.current = setTimeout(() => void load(true), POLL_MS);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [running, data, load]);

  const limit = data?.limits?.questions || 25;
  const edit = (i: number, patch: Partial<AnswerCheckQuestion>) => {
    setQuestions((qs) => qs.map((q, k) => (k === i ? { ...q, ...patch } : q)));
    setDirty(true);
  };

  const save = async () => {
    const clean = questions.map((q) => ({ ...q, question: q.question.trim(), expect: q.expect.trim() })).filter((q) => q.question && q.expect);
    setSaving(true);
    try {
      await httpSaveAnswerChecks(agent.id, { questions: clean, nightly });
      toast.success(t('agentQuality.saved'));
      await load();
    } catch (e) {
      toast.error(`${t('agentQuality.failed')} ${apiError(e).message}`);
    } finally {
      setSaving(false);
    }
  };

  const run = async () => {
    setStarting(true);
    try {
      await httpRunAnswerChecks(agent.id);
      toast.info(t('agentQuality.runQueued'));
      await load(true);
    } catch (e) {
      const err = apiError(e);
      if (err.code === 'ANSWER_CHECKS_LIMITED') toast.info(t('agentQuality.runLimited'));
      else if (err.code === 'ANSWER_CHECKS_EMPTY') toast.info(t('agentQuality.runEmpty'));
      else toast.error(`${t('agentQuality.failed')} ${err.message}`);
    } finally {
      setStarting(false);
    }
  };

  const finished = (data?.runs || []).filter((r) => r.finishedAt);
  const last = data?.lastRun || null;
  const prev = finished[1] || null;
  const change = last && prev ? last.passed - prev.passed : 0;
  const trend = finished.slice(0, 20).reverse();

  return (
    <div className="space-y-4 max-w-3xl" data-testid="answer-checks">
      <p className="text-sm text-gray-600">{t('agentQuality.checksIntro')}</p>

      {last && (
        <div className="rounded border p-3 space-y-2" data-testid="answer-checks-summary">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span className="text-lg font-semibold">
              {t('agentQuality.passedOf').replace('{passed}', String(last.passed)).replace('{total}', String(last.total))}
            </span>
            {last.partial > 0 && <span className="text-sm text-amber-700">{t('agentQuality.partialCount').replace('{n}', String(last.partial))}</span>}
            {change !== 0 && (
              <span className={classNames('text-sm font-medium', change < 0 ? 'text-red-600' : 'text-green-700')}>
                {change < 0
                  ? t('agentQuality.fewerThanBefore').replace('{n}', String(-change))
                  : t('agentQuality.moreThanBefore').replace('{n}', String(change))}
              </span>
            )}
            <span className="text-xs text-gray-500">
              {t(last.trigger === 'nightly' ? 'agentQuality.lastRunNightly' : 'agentQuality.lastRunManual').replace('{date}', fmtDateTime(last.finishedAt))}
            </span>
          </div>
          {trend.length > 1 && (
            <div className="flex items-end gap-1 h-10" aria-label={t('agentQuality.trend')}>
              {trend.map((r) => (
                <div
                  key={r.id}
                  className="w-3 bg-brand-400 rounded-sm"
                  style={{ height: `${Math.max(4, Math.round((40 * r.passed) / Math.max(1, r.total)))}px` }}
                  title={`${fmtDateTime(r.finishedAt)}: ${r.passed}/${r.total}`}
                />
              ))}
            </div>
          )}
          <ul className="divide-y border rounded">
            {last.results.map((r) => (
              <li key={r.id} className="p-2 text-sm">
                <button type="button" className="w-full text-start flex items-start gap-2" onClick={() => setOpen(open === r.id ? null : r.id)}>
                  <span className={classNames('shrink-0 rounded px-1.5 py-0.5 text-[11px]', VERDICT_STYLE[r.verdict])}>{t(`agentQuality.verdict.${r.verdict}`)}</span>
                  <span className="flex-1 break-words">{r.question}</span>
                </button>
                {r.reason && <div className="ms-14 text-xs text-gray-500">{r.reason}</div>}
                {open === r.id && (
                  <div className="ms-14 mt-2 space-y-2 text-xs">
                    <div>
                      <div className="font-semibold text-gray-600">{t('agentQuality.expected')}</div>
                      <div className="whitespace-pre-wrap text-gray-700">{r.expect}</div>
                    </div>
                    <div>
                      <div className="font-semibold text-gray-600">{t('agentQuality.agentAnswered')}</div>
                      <div className="text-gray-700">{r.answer ? <SimpleMarkdown text={r.answer} /> : '-'}</div>
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        {!isDisabled && (
          <button
            type="button"
            onClick={run}
            disabled={starting || running || dirty || !(data?.questions?.length)}
            className="px-3 py-1.5 rounded bg-brand-500 text-white text-sm disabled:opacity-50"
            title={dirty ? t('agentQuality.saveFirst') : undefined}
          >
            {running ? t('agentQuality.running') : t('agentQuality.runNow')}
          </button>
        )}
        {running && <span className="text-xs text-gray-500">{t('agentQuality.runningHint')}</span>}
      </div>

      <div className="space-y-2">
        <div className="text-sm font-semibold text-gray-700">
          {t('agentQuality.questionsTitle')} ({questions.filter((q) => q.question.trim()).length}/{limit})
        </div>
        {questions.map((q, i) => (
          <div key={q.id || `new-${i}`} className="rounded border p-2 space-y-1" data-testid="answer-check-question">
            <input
              className="w-full border rounded px-2 py-1 text-sm"
              placeholder={t('agentQuality.questionPlaceholder')}
              value={q.question}
              maxLength={data?.limits?.questionChars || 500}
              disabled={isDisabled}
              onChange={(e) => edit(i, { question: e.target.value })}
            />
            <textarea
              className="w-full border rounded px-2 py-1 text-sm"
              rows={2}
              placeholder={t('agentQuality.expectPlaceholder')}
              value={q.expect}
              maxLength={data?.limits?.expectChars || 1000}
              disabled={isDisabled}
              onChange={(e) => edit(i, { expect: e.target.value })}
            />
            {!isDisabled && (
              <button
                type="button"
                className="text-xs text-gray-500 underline"
                onClick={() => {
                  setQuestions((qs) => qs.filter((_, k) => k !== i));
                  setDirty(true);
                }}
              >
                {t('agentQuality.remove')}
              </button>
            )}
          </div>
        ))}
        {!isDisabled && (
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              className="px-3 py-1.5 rounded border text-sm disabled:opacity-50"
              disabled={questions.length >= limit}
              onClick={() => {
                setQuestions((qs) => [...qs, { question: '', expect: '' }]);
                setDirty(true);
              }}
            >
              {t('agentQuality.addQuestion')}
            </button>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={nightly}
                onChange={(e) => {
                  setNightly(e.target.checked);
                  setDirty(true);
                }}
              />
              {t('agentQuality.nightly')}
            </label>
            <div className="flex-1" />
            <button type="button" onClick={save} disabled={saving || !dirty} className="px-3 py-1.5 rounded bg-brand-500 text-white text-sm disabled:opacity-50">
              {saving ? t('agentQuality.saving') : t('agentQuality.save')}
            </button>
          </div>
        )}
        <p className="text-xs text-gray-400">{t('agentQuality.nightlyNote')}</p>
      </div>

      {!isDisabled && suggestions.filter((sg) => !questions.some((q) => q.question.trim().toLowerCase() === sg.question.trim().toLowerCase())).length > 0 && (
        <div className="rounded border border-dashed p-3 space-y-2" data-testid="answer-check-suggestions">
          <div className="text-sm font-semibold text-gray-700">{t('agentQuality.suggestionsTitle')}</div>
          <p className="text-xs text-gray-500">{t('agentQuality.suggestionsIntro')}</p>
          <ul className="space-y-2">
            {suggestions
              .filter((sg) => !questions.some((q) => q.question.trim().toLowerCase() === sg.question.trim().toLowerCase()))
              .map((sg) => (
                <li key={sg.question} className="flex items-start gap-2 text-sm">
                  <div className="flex-1 min-w-0">
                    <div className="font-medium break-words">
                      {sg.url ? (
                        <a href={sg.url} target="_blank" rel="noreferrer" className="hover:underline">
                          {sg.question}
                        </a>
                      ) : (
                        sg.question
                      )}
                    </div>
                    <div className="text-xs text-gray-500 line-clamp-2">{sg.expect}</div>
                  </div>
                  <button
                    type="button"
                    className="shrink-0 px-2 py-1 rounded border text-xs disabled:opacity-50"
                    disabled={questions.filter((q) => q.question.trim()).length >= limit}
                    onClick={() => {
                      setQuestions((qs) => [...qs.filter((q) => q.question.trim() || q.expect.trim()), { question: sg.question, expect: sg.expect }]);
                      setDirty(true);
                    }}
                  >
                    {t('agentQuality.addSuggestion')}
                  </button>
                </li>
              ))}
          </ul>
        </div>
      )}
    </div>
  );
};
