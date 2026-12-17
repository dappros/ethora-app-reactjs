// The ethora.com header shows "Log in" instead of "Start free" when the base
// admin app has marked the browser with a .ethora.com cookie.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { siteAccountCookie } from '../../src/utils/siteAccountCookie.ts';

test('the base app on an ethora.com host marks the browser for a year on .ethora.com', () => {
  const cookie = siteAccountCookie('app.chat.ethora.com', true);
  assert.match(cookie, /^ethora_account=1;/);
  assert.match(cookie, /; domain=\.ethora\.com;/);
  assert.match(cookie, /; max-age=31536000;/);
  assert.match(cookie, /; secure; samesite=lax$/);
  assert.equal(siteAccountCookie('APP.CHAT-QA.ETHORA.COM.', true).startsWith('ethora_account=1;'), true);
});

test('hosted customer apps do not mark the browser', () => {
  assert.equal(siteAccountCookie('acme.chat.ethora.com', false), '');
});

test('hosts outside ethora.com write nothing', () => {
  assert.equal(siteAccountCookie('localhost', true), '');
  assert.equal(siteAccountCookie('app.example.com', true), '');
  assert.equal(siteAccountCookie('app.notethora.com', true), '');
});
