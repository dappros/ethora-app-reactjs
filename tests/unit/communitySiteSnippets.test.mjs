import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SITE_PATH, siteSnippets } from '../../src/components/Community/siteSnippets.ts';

// Community > Settings > "Put the community on your website": every snippet
// names this App and this install's API, passes the path unchanged with the
// three headers (App, path, the visitor's host) and drops the site's cookies.

const appId = '0123456789abcdef01234567';
const s = siteSnippets(appId, 'https://api.example.net/v2');

test('the DNS record points at the install', () => {
  assert.equal(s.dns, 'community  CNAME  api.example.net.');
});

test('every proxy snippet names the App, the base and the API, and drops cookies', () => {
  for (const [name, code] of Object.entries({ nginx: s.nginx, caddy: s.caddy, apache: s.apache, worker: s.worker })) {
    assert.match(code, new RegExp(appId), name);
    assert.match(code, /X-Community-App/, name);
    assert.match(code, new RegExp(`X-Community-Base'?,? '?"?${SITE_PATH}`), name);
    assert.match(code, /https:\/\/api\.example\.net(?!\/v2)/, name);
    assert.match(code, /[Cc]ookie/, name);
    assert.doesNotMatch(code, /\/v2/, name);
  }
});

test('the visitor\'s host goes on as X-Forwarded-Host', () => {
  assert.match(s.nginx, /proxy_set_header X-Forwarded-Host \$host;/);
  assert.match(s.caddy, /header_up X-Forwarded-Host \{host\}/);
  assert.match(s.worker, /headers\.set\('X-Forwarded-Host', url\.host\)/);
  // mod_proxy adds it by itself, with the backend's own Host.
  assert.match(s.apache, /ProxyPreserveHost Off/);
});

test('the path is passed unchanged, with its slash', () => {
  assert.match(s.nginx, /location \/community\/ \{\n {4}proxy_pass https:\/\/api\.example\.net;/);
  assert.match(s.nginx, /location = \/community \{\n {4}return 301 \/community\/;/);
  assert.match(s.apache, /ProxyPass "https:\/\/api\.example\.net\/community\/"/);
  assert.match(s.worker, /fetch\(API \+ url\.pathname \+ url\.search/);
});

test('an install on plain http gets no TLS lines', () => {
  const local = siteSnippets(appId, 'http://localhost:8080');
  assert.doesNotMatch(local.nginx, /proxy_ssl_server_name/);
  assert.doesNotMatch(local.apache, /SSLProxyEngine/);
  assert.match(local.nginx, /proxy_set_header Host localhost;/);
});
