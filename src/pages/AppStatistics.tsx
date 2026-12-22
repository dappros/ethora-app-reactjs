import { dayFormat } from '../utils/dateLocale';
import classNames from 'classnames';
import { DateTime, Duration } from 'luxon';
import { ReactElement, useEffect, useMemo, useState } from 'react';
import { ar, enUS, es, fr, id, it, ja, ko, ptBR, tr, uk, vi, zhCN } from 'date-fns/locale';
import { DateRange } from 'react-date-range';
import { Link, useParams, useSearchParams } from 'react-router-dom';

import 'react-date-range/dist/styles.css';
import 'react-date-range/dist/theme/default.css';

// Components
import { LineChartLocal } from '../components/Statistics/LineChartLocal';
import { AiUsageBreakdown } from '../components/Statistics/AiUsageBreakdown';
import { AiBudgetCard } from '../components/Statistics/AiBudgetCard';

// Http
import { httpGetGraphStatistic, httpStatisticsCsv } from '../http';

// Icons
import downloadIcon from '../assets/icons/Download.svg';

// Styles
import './AppStatistics.scss';
import { Loading } from '../components/Loading';
import { useTranslation } from '../i18n/useTranslation';
import MailOutlineIcon from '@mui/icons-material/MailOutline';

// Month and weekday names of the date picker (react-date-range takes a
// date-fns locale; date-fns is its peer dependency).
const CALENDAR_LOCALES = { en: enUS, zh: zhCN, es, ar, pt: ptBR, uk, ja, tr, vi, ko, id, fr, it };

// Data
// `name` stays a fixed English identifier - it's compared against itself
// (selectedTab.name === tab.name) and surfaced as the stats-box title. Only
// the rendered label goes through t(labelKey); the canonical value never
// changes, so URL persistence / internal comparisons are unaffected.
const tabs: Record<string, string>[] = [
  { name: 'Users', value: 'users', labelKey: 'appStatistics.tabUsers' },
  { name: 'Sessions', value: 'sessions', labelKey: 'appStatistics.tabSessions' },
  { name: 'Chats', value: 'chats', labelKey: 'appStatistics.tabChats' },
  { name: 'Messages', value: 'messages', labelKey: 'appStatistics.tabMessages' },
  { name: 'API calls', value: 'apiCalls', labelKey: 'appStatistics.tabApiCalls' },
  { name: 'AI tokens', value: 'aitokens', labelKey: 'appStatistics.tabAiTokens' },
  { name: 'Assets', value: 'issuance', labelKey: 'appStatistics.tabAssets' },
  { name: 'Transactions', value: 'transactions', labelKey: 'appStatistics.tabTransactions' },
  { name: 'Files', value: 'files', labelKey: 'appStatistics.tabFiles' },
];
// Tabs that chart two lines; the tab's total is their sum.
const LINES: Record<string, { key: string; labelKey: string }[]> = {
  users: [
    { key: 'users', labelKey: 'appStatistics.lineRegistered' },
    { key: 'visitors', labelKey: 'appStatistics.lineVisitors' },
  ],
  sessions: [
    { key: 'sessions', labelKey: 'appStatistics.lineSignIns' },
    { key: 'widgetSessions', labelKey: 'appStatistics.lineWidgetSessions' },
  ],
  apiCalls: [
    { key: 'apiCalls', labelKey: 'appStatistics.lineApiCalls' },
    { key: 'widgetCalls', labelKey: 'appStatistics.lineWidgetCalls' },
  ],
};
const tabTotal = (value: string, counts: Record<string, number>) =>
  (LINES[value] || [{ key: value }]).reduce((sum, l) => sum + (Number(counts[l.key]) || 0), 0);

const timePeriods = ['24 hours', '7 days', '30 days', 'Select period'];
// Export CSV and Email reports: one look, the period button's height.
const STAT_BUTTON =
  'flex h-10 flex-auto sm:flex-none items-center justify-center gap-2 rounded-xl border border-gray-300 bg-gray-100 px-4 text-gray-950 hover:bg-gray-200 disabled:opacity-60';
// Time-period display labels. `timePeriod` itself stays the canonical
// English string - it's switched on in calculateDates() and persisted in
// the URL - only the rendered text is looked up through this map.
const PERIOD_LABEL_KEYS: Record<string, string> = {
  '24 hours': 'appStatistics.period24h',
  '7 days': 'appStatistics.period7d',
  '30 days': 'appStatistics.period30d',
  'Select period': 'appStatistics.periodSelect',
};

export const AppStatistics = (): ReactElement => {
  const { t, language, locale } = useTranslation();
  const { appId } = useParams<string>();
  const [searchParams, setSearchParams] = useSearchParams();

  const [graphStatistics, setGraphStatistics] = useState<
    Record<string, { value: number; name: string }[]>
  >({});
  const [graphStatisticsCont, setGraphStatisticsCount] = useState<
    Record<string, number>
  >({});
  // First day widget sessions were counted on this install (none before).
  const [widgetSince, setWidgetSince] = useState<string | null>(null);
  
  const tabFromUrl = searchParams.get('tab');
  const periodFromUrl = searchParams.get('period');
  
  const [selectedTab, setSelectedTab] = useState(() => {
    const savedTab = tabs.find(tab => tab.value === tabFromUrl);
    return savedTab || tabs[1];
  });
  
  const [timePeriod, setTimePeriod] = useState<string>(() => {
    return periodFromUrl || '7 days';
  });
  
  const [isOpen, setIsOpen] = useState<boolean>(false);
  const [customRangeVisible, setCustomRangeVisible] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(false);

  const [dateRange, setDateRange] = useState(() => {
    const savedRange = searchParams.get('dateRange');
    return savedRange ? JSON.parse(savedRange) : [{
      startDate: new Date(),
      endDate: new Date(),
      key: 'selection'
    }];
  });

  useEffect(() => {
    setSearchParams(params => {
      params.set('tab', selectedTab.value);
      return params;
    });
  }, [selectedTab, setSearchParams]);

  useEffect(() => {
    setSearchParams(params => {
      params.set('period', timePeriod);
      return params;
    });
  }, [timePeriod, setSearchParams]);

  useEffect(() => {
    setSearchParams(params => {
      params.set('dateRange', JSON.stringify(dateRange));
      return params;
    });
  }, [dateRange, setSearchParams]);

  const calculateDates = (period: string) => {
    const endDate = DateTime.now();
    let startDate;

    switch (period) {
      case '24 hours':
        startDate = endDate.minus(Duration.fromObject({ hours: 24 }));
        break;
      case '7 days':
        startDate = endDate.minus(Duration.fromObject({ days: 7 }));
        break;
      case '30 days':
        startDate = endDate.minus(Duration.fromObject({ days: 30 }));

        break;
      default:
        startDate = DateTime.now().startOf('month');
    }

    return { startDate: startDate.toISO(), endDate: endDate.toISO() };
  };

  const [dates, setDates] = useState(() => calculateDates(timePeriod));

  const convert = (
    data: Record<string, { x: number[]; y: number[] } | number>
  ) => {
    const result: Record<string, { value: number; name: string }[]> = {};
    for (const d in data) {
      if (d === 'widgetCountedSince') {
        setWidgetSince(typeof data[d] === 'string' ? (data[d] as unknown as string) : null);
        continue;
      }
      if (!data[d] || (typeof data[d] !== 'number' && !Array.isArray((data[d] as { y?: unknown }).y))) continue;
      if (typeof data[d] === 'number') {
        if (d === 'apiCallCount') {
          setGraphStatisticsCount((count) => {
            return {
              ...count,
              apiCalls: data[d] as number,
            };
          });
          continue;
        }
        setGraphStatisticsCount((count) => {
          return {
            ...count,
            [d.slice(0, -5)]: data[d] as number,
          };
        });
        continue;
      }
      const converted = [];

      for (const [index, value] of data[d].y.entries()) {
        converted.push({
          value: value,
          name: DateTime.fromMillis(data[d].x[index]).toFormat('yyyy-MM-dd'),
        });
      }

      result[d] = converted;
    }

    return result;
  };

  const getData = async () => {
    setIsLoading(true);

    try {
      if (appId) {
        // Calendar days as the viewer sees them: an instant would land on
        // the previous day on the server for anyone east of UTC.
        const response = await httpGetGraphStatistic(
          appId,
          DateTime.fromISO(dates.startDate).toISODate() || dates.startDate,
          DateTime.fromISO(dates.endDate).toISODate() || dates.endDate
        );
        const result = convert(response.data);
        setGraphStatistics(result);
        setIsLoading(false);
      }
    } catch (error) {
        setIsLoading(false);
        console.error(error);
    }
  };

  const statistics = useMemo(() => {
    let formattedPeriod = timePeriod;

    if (timePeriod !== 'Select period') {
      const startDateFormatted = DateTime.fromISO(dates.startDate).toFormat(
        dayFormat()
      );
      const endDateFormatted = DateTime.fromISO(dates.endDate).toFormat(
        dayFormat()
      );
      formattedPeriod = `${t(PERIOD_LABEL_KEYS[timePeriod] ?? timePeriod)} (${startDateFormatted} - ${endDateFormatted})`;
    }

    return {
      title: t(selectedTab.labelKey),
      value: tabTotal(selectedTab.value, graphStatisticsCont),
      period: formattedPeriod,
    };
  }, [
    t,
    timePeriod,
    selectedTab.name,
    selectedTab.value,
    selectedTab.labelKey,
    graphStatisticsCont,
    dates.startDate,
    dates.endDate,
  ]);

  const statisticValue = useMemo(() => {
    return (statistics.value || 0).toLocaleString(locale || 'en');
  }, [statistics.value, locale]);

  const handleOptionClick = (option: string) => {
    setTimePeriod(option);
    setIsOpen(false);

    if (option === 'Select period') {
      setCustomRangeVisible(true);
    } else {
      setDates(calculateDates(option));
      setCustomRangeVisible(false);
    }
  };

  const handleOpenDateRange = () => {
    if (customRangeVisible) {
      setIsOpen(false);
      setCustomRangeVisible(false);
      return;
    }

    setIsOpen(!isOpen);
  };

  const handleApplyCustomPeriod = () => {
    if (dateRange[0].startDate && dateRange[0].endDate) {
      setDates({
        startDate: DateTime.fromJSDate(dateRange[0].startDate).toISO()!,
        endDate: DateTime.fromJSDate(dateRange[0].endDate).toISO()!,
      });

      setTimePeriod(
        `${DateTime.fromJSDate(dateRange[0].startDate).toFormat(dayFormat())} - ${DateTime.fromJSDate(dateRange[0].endDate).toFormat(dayFormat())}`
      );
      setCustomRangeVisible(false);
    }
  };

  // What the page shows, for this App and period, as a CSV file (one row per
  // day). Only the App's owner or an admin of it gets the file.
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');
  const onExportCsv = async () => {
    if (!appId) return;
    setExporting(true);
    setExportError('');
    try {
      const from = DateTime.fromISO(dates.startDate).toISODate() || dates.startDate;
      const to = DateTime.fromISO(dates.endDate).toISODate() || dates.endDate;
      const response = await httpStatisticsCsv(appId, from, to);
      const disposition = String(response.headers?.['content-disposition'] || '');
      const name = /filename="?([^";]+)"?/.exec(disposition)?.[1] || `statistics-${from}-${to}.csv`;
      const url = URL.createObjectURL(response.data);
      const link = document.createElement('a');
      link.href = url;
      link.download = name;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      const status = (e as { response?: { status?: number } })?.response?.status;
      setExportError(status === 403 ? t('appStatistics.exportForbidden') : t('appStatistics.exportFailed'));
    } finally {
      setExporting(false);
    }
  };

  useEffect(() => {
    getData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appId, dates]);

  return (
    <div className="h-full w-full overflow-x-hidden overflow-y-auto">
      <div className="flex items-start justify-between gap-4">
        <h2 className="text-lg font-semibold hidden md:block md:leading-10">{t('appStatistics.heading')}</h2>

        {/* The period, Export CSV and Email reports: one row, all 40px high
            with the same top edge; on a phone they wrap onto lines of their
            own instead of overlapping. */}
        <div className="flex flex-wrap items-center gap-3 justify-end w-full md:w-auto" data-testid="stat-controls">
          <div className="relative w-full sm:w-64">
            <button
              onClick={handleOpenDateRange}
              className={`w-full h-10 px-4 flex justify-between items-center bg-gray-100 text-gray-950 border border-brand-500 rounded-xl focus:outline-none`}
            >
              <span>
                {customRangeVisible &&
                dateRange[0].startDate &&
                dateRange[0].endDate
                  ? `${DateTime.fromJSDate(dateRange[0].startDate).toFormat(dayFormat())} - ${DateTime.fromJSDate(dateRange[0].endDate).toFormat(dayFormat())}`
                  : t(PERIOD_LABEL_KEYS[timePeriod] ?? timePeriod)}
              </span>
              <span
                className={`transform transition-transform ${isOpen ? 'rotate-180' : 'rotate-0'}`}
              >
                &#9662;
              </span>
            </button>

            {isOpen && (
              <div className="absolute mt-1 w-full bg-white border border-gray-200 rounded-xl shadow-lg z-10">
                {timePeriods.map((option) => (
                  <div
                    key={option}
                    onClick={() => handleOptionClick(option)}
                    className={classNames(
                      'px-4 py-2 cursor-pointer hover:bg-gray-100 flex items-center',
                      option === timePeriod
                        ? 'text-brand-500 font-semibold'
                        : 'text-gray-700'
                    )}
                  >
                    <div className="w-4 me-2 flex items-center justify-center">
                      {option === timePeriod && (
                        <span className=" text-brand-500">&#10003;</span>
                      )}
                    </div>
                    {t(PERIOD_LABEL_KEYS[option] ?? option)}
                  </div>
                ))}
              </div>
            )}

            {customRangeVisible && (
              <div className="absolute top-16 z-20 bg-white border border-gray-200 rounded-xl p-3 pt-0 shadow-lg">
                <DateRange
                  locale={CALENDAR_LOCALES[language]}
                  maxDate={new Date()}
                  editableDateInputs={true}
                  onChange={(item) =>
                    setDateRange([
                      {
                        startDate: item.selection.startDate ?? new Date(),
                        endDate: item.selection.endDate ?? new Date(),
                        key: 'selection',
                      },
                    ])
                  }
                  moveRangeOnFirstSelection={false}
                  ranges={dateRange}
                />
                <div className="flex justify-between mt-4 gap-2">
                  <button
                    onClick={() => setCustomRangeVisible(false)}
                    className="border border-gray-300 px-4 py-2 rounded-xl flex-1"
                  >
                    {t('appStatistics.cancel')}
                  </button>
                  <button
                    onClick={handleApplyCustomPeriod}
                    className="bg-brand-500 text-white px-4 py-2 rounded-xl flex-1"
                  >
                    {t('appStatistics.apply')}
                  </button>
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            disabled={exporting}
            onClick={() => void onExportCsv()}
            className={STAT_BUTTON}
            data-testid="stat-export-csv"
          >
            <img src={downloadIcon} alt="" aria-hidden="true" className="h-5 w-5" />
            <span className="whitespace-nowrap">{t('appStatistics.exportCsv')}</span>
          </button>
          <Link className={STAT_BUTTON} to={`/app/account?tab=${encodeURIComponent('Email reports')}`} data-testid="stat-email-reports">
            <MailOutlineIcon sx={{ fontSize: 20 }} aria-hidden="true" />
            <span className="whitespace-nowrap">{t('appStatistics.emailReportsLink')}</span>
          </Link>
        </div>
      </div>
      {exportError && <p className="mt-2 text-end text-xs text-red-700" role="alert" data-testid="stat-export-error">{exportError}</p>}

      <div className="flex flex-col md:flex-row mt-4 ">
        <div className="md:w-1/4 mb-4 pe-4 md:mb-0 border-b md:border-b-0 md:border-e border-gray-200">
          <ul className="space-y-2 flex justify-between items-center md:block overflow-x-auto scrollbar-hide">
            {tabs.map((tab, index) => (
              <li
                key={tab.name}
                className={classNames(
                  'pb-2',
                  selectedTab.name === tab.name &&
                    'border-b-2 border-brand-500',
                  index !== tabs.length - 1 && 'md:border-b md:border-gray-200',
                  index === tabs.length - 1 && 'md:border-0'
                )}
                onClick={() => !tab.disabled && setSelectedTab(tab)}
              >
                <div
                  className={classNames(
                    'w-full py-3 px-4 p-2 rounded-lg cursor-pointer',
                    selectedTab.name === tab.name ? 'md:bg-brand-150' : '',
                    tab.disabled ? 'cursor-not-allowed bg-gray-100' : ''
                  )}
                >
                  <span
                    className={classNames(
                      'text-sm md:text-base whitespace-nowrap',
                      selectedTab.name === tab.name
                        ? 'text-brand-500 font-semibold'
                        : 'text-gray-500 md:text-gray-950',
                      tab.disabled ? 'text-gray-400 md:text-gray-400' : ''
                    )}
                  >
                    {t(tab.labelKey)}{' '}
                    <span className="font-normal" data-testid={`stat-total-${tab.value}`}>({tabTotal(tab.value, graphStatisticsCont).toLocaleString(locale || 'en')})</span>
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <div className="md:w-3/4 md:ps-4">
          <div className={classNames(
            "flex items-center space-x-2 rtl:space-x-reverse",
            isLoading? "opacity-40" : "opacity-100"
          )}>
            <div>
              <span className={classNames(
                "text-4xl font-bold ",
                isLoading? "text-gray-500" : "text-brand-500"
              )}>
                {statisticValue}
              </span>
            </div>
            <div>
              <span className="text-sm text-gray-500">
                {statistics.title}
              </span>
              <p className="text-gray-500 text-sm">{t('appStatistics.forPrefix')} {statistics.period}</p>
            </div>
          </div>
          {/* What the number counts. */}
          <p className="mt-2 text-sm text-gray-600" data-testid="stat-explain">{t(`appStatistics.explain.${selectedTab.value}`)}</p>
          {(selectedTab.value === 'sessions' || selectedTab.value === 'apiCalls') && (
            <p className="mt-1 text-xs text-gray-500" data-testid="stat-widget-since">
              {widgetSince
                ? t('appStatistics.widgetSince').replace('{date}', DateTime.fromISO(widgetSince).setLocale(locale || 'en').toLocaleString(DateTime.DATE_MED))
                : t('appStatistics.widgetSinceNow')}
            </p>
          )}
          <div className="mt-6 rounded-lg h-48 xs:h-[415px] flex items-center justify-center relative">
            {isLoading
              ? <Loading style='absolute'/>
              : <LineChartLocal
              data={graphStatistics[selectedTab.value]}
              name={selectedTab.name}
              series={LINES[selectedTab.value]?.map((l) => ({ key: l.key, label: t(l.labelKey), data: graphStatistics[l.key] || [] }))}
            />}
          </div>
          {selectedTab.value === 'aitokens' && appId && (
            <>
              <div className="mt-6"><AiBudgetCard appId={appId} /></div>
              <AiUsageBreakdown appId={appId} startDate={dates.startDate} endDate={dates.endDate} />
            </>
          )}
        </div>
      </div>
    </div>
  );
};
