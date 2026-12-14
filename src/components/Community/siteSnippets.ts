// The snippets of "Put the community on your website" (Community > Settings),
// filled in with the App's id and this install's API. The same steps, with
// placeholders, are in the monoserver's docs/COMMUNITY_ON_YOUR_SITE.md.
//
// A path on the App's site: its proxy passes /community/ unchanged to the
// API, names the App, the path and the visitor's host in three headers (the
// pages are listed by search engines only at their public address; unlike
// X-Forwarded-Host, X-Community-Host is not rewritten by proxies on the way)
// and does not pass on the site's cookies.

export const SITE_PATH = '/community';

export interface SiteSnippets {
  dns: string;
  nginx: string;
  caddy: string;
  apache: string;
  worker: string;
}

// api: this install's API origin, e.g. https://api.example.net
export function siteSnippets(appId: string, api: string): SiteSnippets {
  const origin = new URL(api).origin;
  const host = new URL(api).hostname;
  const https = origin.startsWith('https:');
  const P = SITE_PATH;
  return {
    dns: `community  CNAME  ${host}.`,
    nginx: [
      `location = ${P} {`,
      `    return 301 ${P}/;`,
      '}',
      `location ${P}/ {`,
      `    proxy_pass ${origin};`,
      '    proxy_http_version 1.1;',
      ...(https ? ['    proxy_ssl_server_name on;'] : []),
      `    proxy_set_header Host ${host};`,
      '    proxy_set_header X-Forwarded-Host $host;',
      '    proxy_set_header X-Forwarded-Proto $scheme;',
      '    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;',
      `    proxy_set_header X-Community-App ${appId};`,
      `    proxy_set_header X-Community-Base ${P};`,
      '    proxy_set_header X-Community-Host $host;',
      '    proxy_set_header Cookie "";',
      '}',
    ].join('\n'),
    caddy: [
      `redir ${P} ${P}/ 301`,
      `handle ${P}/* {`,
      `\treverse_proxy ${origin} {`,
      '\t\theader_up Host {upstream_hostport}',
      '\t\theader_up X-Forwarded-Host {host}',
      `\t\theader_up X-Community-App ${appId}`,
      `\t\theader_up X-Community-Base ${P}`,
      '\t\theader_up X-Community-Host {host}',
      '\t\theader_up -Cookie',
      '\t}',
      '}',
    ].join('\n'),
    apache: [
      ...(https ? ['SSLProxyEngine on'] : []),
      'ProxyPreserveHost Off',
      `RedirectMatch 301 ^${P}$ ${P}/`,
      `<Location "${P}/">`,
      `    ProxyPass "${origin}${P}/"`,
      `    ProxyPassReverse "${origin}${P}/"`,
      `    RequestHeader set X-Community-App "${appId}"`,
      `    RequestHeader set X-Community-Base "${P}"`,
      '    RequestHeader set X-Community-Host "%{HTTP_HOST}s"',
      '    RequestHeader unset Cookie',
      '</Location>',
    ].join('\n'),
    worker: [
      `const API = '${origin}';`,
      `const APP = '${appId}';`,
      '',
      'export default {',
      '  async fetch(request) {',
      '    const url = new URL(request.url);',
      `    if (url.pathname === '${P}') return Response.redirect(url.origin + '${P}/', 301);`,
      '    const headers = new Headers(request.headers);',
      "    headers.delete('cookie');",
      "    headers.set('X-Forwarded-Host', url.host);",
      "    headers.set('X-Community-App', APP);",
      `    headers.set('X-Community-Base', '${P}');`,
      '    headers.set(\'X-Community-Host\', url.host);',
      "    return fetch(API + url.pathname + url.search, { method: request.method, headers, redirect: 'manual' });",
      '  },',
      '};',
    ].join('\n'),
  };
}
