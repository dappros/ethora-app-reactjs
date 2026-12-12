import { useEffect, useState } from 'react';
import { CommunityInsights, InsightTopic, communityApi } from '../../communityApi';
import { useTranslation } from '../../i18n/useTranslation';
import { apiError } from '../../utils/apiError';
import { secondary } from './ReviewQueue';

type Cell = string | number;

// A cell that starts like a formula is text to a spreadsheet only when quoted
// with a leading apostrophe.
const csvCell = (v: Cell) => {
  const s = String(v);
  return `"${(/^[=+\-@\t\r]/.test(s) && typeof v === 'string' ? `'${s}` : s).replace(/"/g, '""')}"`;
};

function download(name: string, rows: Cell[][]) {
  const url = URL.createObjectURL(new Blob(['﻿', rows.map((r) => r.map(csvCell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

const ANSWERERS = ['team', 'member', 'ai', 'none'] as const;
const BAR: Record<(typeof ANSWERERS)[number], string> = { team: 'bg-brand-500', member: 'bg-green-600', ai: 'bg-sky-500', none: 'bg-gray-300' };

export function InsightsPanel({ appId, url }: { appId: string; url: string | null }) {
  const { t } = useTranslation();
  const [data, setData] = useState<CommunityInsights | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    communityApi.insights(appId).then(setData).catch((e) => setError(apiError(e).message));
  }, [appId]);

  if (error) return <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p>;
  if (!data) return <p className="text-sm text-gray-500">{t('community.loading')}</p>;

  const col = (k: string) => t(`community.ins.col.${k}`);
  type Table = { key: string; head: string[]; rows: { link?: string; cells: Cell[] }[] };
  const topicLink = (x: { number: number; slug: string }) => (url ? `${url}topic/${x.number}-${x.slug}/` : undefined);
  const topicTable = (key: string, list: InsightTopic[], extra: 'asked' | 'week'): Table => ({
    key,
    head: [col('topic'), col('forum'), col(extra), col('replies'), col('views')],
    rows: list.map((x) => ({ link: topicLink(x), cells: [x.title, x.forum, x[extra], x.replies, x.views] })),
  });
  const tables: Table[] = [
    topicTable('mostAsked', data.mostAsked, 'asked'),
    topicTable('unanswered', data.unanswered, 'asked'),
    topicTable('active', data.active, 'week'),
    {
      key: 'polls',
      head: [col('topic'), col('votes'), col('leading'), col('state')],
      rows: (data.polls ?? []).map((p) => ({ link: topicLink(p), cells: [p.title, p.votes, p.leading, t(`community.ins.${p.open ? 'open' : 'closed'}`)] })),
    },
    {
      key: 'perForum',
      head: [col('forum'), col('members'), col('topics'), col('replies'), col('views'), col('week'), t('community.ins.unanswered')],
      rows: data.perForum.map((f) => ({ cells: [f.forum, f.members ?? 0, f.topics, f.replies, f.views, f.week, f.unanswered] })),
    },
  ];
  const total = data.totals.questions || 1;
  const share = (n: number) => Math.round((100 * n) / total);
  const csv = () =>
    download('community-insights.csv', [
      [t('community.ins.answered')],
      ...ANSWERERS.map((k) => [t(`community.ins.${k}`), data.answered[k], `${share(data.answered[k])}%`]),
      ...tables.flatMap((x) => [[], [t(`community.ins.${x.key}`)], x.head, ...x.rows.map((r) => r.cells)]),
    ]);

  return (
    <div className="grid gap-8" data-testid="community-insights">
      <section>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-xl font-semibold">{t('community.ins.answered')}</h3>
          <button type="button" className={secondary} onClick={csv}>{t('community.ins.csv')}</button>
        </div>
        <p className="mb-3 text-sm text-gray-600">{t('community.ins.answered.hint').replace('{n}', String(data.totals.questions))}</p>
        <div className="flex h-3 max-w-[720px] gap-px overflow-hidden rounded-full" aria-hidden="true">
          {ANSWERERS.map((k) => (data.answered[k] ? <span key={k} className={BAR[k]} style={{ width: `${share(data.answered[k])}%` }} /> : null))}
        </div>
        <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-sm">
          {ANSWERERS.map((k) => (
            <li key={k} className="flex items-center gap-2">
              <span className={`h-3 w-3 rounded-sm ${BAR[k]}`} aria-hidden="true" />
              {t(`community.ins.${k}`)} <b className="tabular-nums">{data.answered[k]}</b> <span className="tabular-nums text-gray-500">{share(data.answered[k])}%</span>
            </li>
          ))}
        </ul>
      </section>
      {tables.map((x) => (
        <section key={x.key}>
          <h3 className="mb-2 text-xl font-semibold">{t(`community.ins.${x.key}`)}</h3>
          {!x.rows.length ? (
            <p className="text-sm text-gray-500">{t('community.ins.empty')}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-sm">
                <thead>
                  <tr className="border-b border-gray-200 text-left text-gray-500">
                    {x.head.map((h, i) => <th key={h} scope="col" className={`py-2 pr-4 font-semibold ${typeof x.rows[0].cells[i] === 'number' ? 'text-right' : ''}`}>{h}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {x.rows.map((r) => (
                    <tr key={String(r.cells[0])} className="border-b border-gray-100">
                      {r.cells.map((c, i) => (
                        <td key={x.head[i]} className={`py-2 pr-4 ${typeof c === 'number' ? 'text-right tabular-nums' : ''}`}>
                          {i === 0 && r.link ? <a className="text-brand-500 hover:underline" href={r.link} target="_blank" rel="noreferrer">{c}</a> : c}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ))}
    </div>
  );
}
