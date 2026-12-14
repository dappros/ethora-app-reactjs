// Community > Settings: the App's website on the pages. The site's name,
// linking out, before the community's own in the top bar, and up to six more
// links (top bar and footer).
import { WebsiteLink } from '../../communityApi';
import { useTranslation } from '../../i18n/useTranslation';
import { field, labelClass, secondary } from './ReviewQueue';

export const MAX_LINKS = 6;
// https, or http on this machine (backend community/store.js linkUrl).
export const LINK_PATTERN = 'https://\\S+|http://(localhost|127\\.0\\.0\\.1)(:[0-9]+)?(/\\S*)?';

const small = 'rounded-lg border border-gray-300 px-2 py-1 text-sm text-gray-700 hover:bg-gray-100 disabled:opacity-40';

export function WebsiteLinks({
  siteLink,
  links,
  onChange,
}: {
  siteLink: WebsiteLink;
  links: WebsiteLink[];
  onChange: (patch: { siteLink?: WebsiteLink; links?: WebsiteLink[] }) => void;
}) {
  const { t } = useTranslation();
  const setLink = (i: number, patch: Partial<WebsiteLink>) => onChange({ links: links.map((l, j) => (j === i ? { ...l, ...patch } : l)) });
  const move = (i: number, by: number) => {
    const next = [...links];
    const [l] = next.splice(i, 1);
    next.splice(i + by, 0, l);
    onChange({ links: next });
  };
  const siteSet = Boolean(siteLink.label || siteLink.url);
  return (
    <fieldset data-testid="community-website-links">
      <legend className={labelClass}>{t('community.set.website')}</legend>
      <p className="mb-3 text-sm text-gray-600">{t('community.set.website.hint')}</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <label>
          <span className="mb-1 block text-sm">{t('community.set.siteLink.label')}</span>
          <input className={field} maxLength={40} required={siteSet} placeholder="Example" value={siteLink.label} onChange={(e) => onChange({ siteLink: { ...siteLink, label: e.target.value } })} />
        </label>
        <label>
          <span className="mb-1 block text-sm">{t('community.set.siteLink.url')}</span>
          <input className={field} type="url" required={siteSet} pattern={LINK_PATTERN} placeholder="https://example.com" value={siteLink.url} onChange={(e) => onChange({ siteLink: { ...siteLink, url: e.target.value.trim() } })} />
        </label>
      </div>
      <p className="mb-2 mt-4 text-sm font-semibold">{t('community.set.links')}</p>
      <ul className="grid gap-2">
        {links.map((l, i) => (
          <li key={i} className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_auto]">
            <input className={field} aria-label={t('community.set.link.label')} placeholder={t('community.set.link.label')} maxLength={40} required value={l.label} onChange={(e) => setLink(i, { label: e.target.value })} />
            <input className={field} type="url" aria-label={t('community.set.link.url')} placeholder="https://example.com/page" pattern={LINK_PATTERN} required value={l.url} onChange={(e) => setLink(i, { url: e.target.value.trim() })} />
            <span className="flex gap-1">
              <button type="button" className={small} aria-label={t('community.set.link.up')} title={t('community.set.link.up')} disabled={i === 0} onClick={() => move(i, -1)}>&uarr;</button>
              <button type="button" className={small} aria-label={t('community.set.link.down')} title={t('community.set.link.down')} disabled={i === links.length - 1} onClick={() => move(i, 1)}>&darr;</button>
              <button type="button" className={small} aria-label={t('community.set.link.remove')} title={t('community.set.link.remove')} onClick={() => onChange({ links: links.filter((_, j) => j !== i) })}>&times;</button>
            </span>
          </li>
        ))}
      </ul>
      {links.length < MAX_LINKS && (
        <button type="button" className={`${secondary} mt-2`} onClick={() => onChange({ links: [...links, { label: '', url: '' }] })}>
          {t('community.set.link.add')}
        </button>
      )}
    </fieldset>
  );
}
