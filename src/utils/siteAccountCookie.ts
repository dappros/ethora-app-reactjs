export const SITE_ACCOUNT_COOKIE = 'ethora_account';

const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;

export function siteAccountCookie(hostname: string, isBaseHost: boolean): string {
  const host = hostname.trim().toLowerCase().replace(/\.$/, '');
  if (!isBaseHost) return '';
  if (host !== 'ethora.com' && !host.endsWith('.ethora.com')) return '';
  return `${SITE_ACCOUNT_COOKIE}=1; domain=.ethora.com; path=/; max-age=${ONE_YEAR_SECONDS}; secure; samesite=lax`;
}
