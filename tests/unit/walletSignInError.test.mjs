import { test } from 'node:test';
import assert from 'node:assert/strict';
import { walletSignInErrorKey } from '../../src/utils/walletSignInError.ts';

test('wallet sign-in error codes pick their message', () => {
  assert.equal(walletSignInErrorKey('REGISTRATION_DISABLED'), 'authRegistrationClosed.walletNoAccount');
  assert.equal(walletSignInErrorKey('WALLET_CHALLENGE_INVALID'), 'authMetamaskButton.tryAgain');
  assert.equal(walletSignInErrorKey('WALLET_SIGNUP_IN_PROGRESS'), 'authMetamaskButton.tryAgain');
  assert.equal(walletSignInErrorKey('SIGNUP_IP_BLOCKED'), 'userSuspension.signupBlocked');
  assert.equal(walletSignInErrorKey(undefined), 'authMetamaskButton.loginFailed');
});
