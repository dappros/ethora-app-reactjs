/** Toast key for a failed wallet sign-in, by the API error code. */
export function walletSignInErrorKey(code?: string): string {
  switch (code) {
    case 'REGISTRATION_DISABLED':
      return 'authRegistrationClosed.walletNoAccount';
    case 'SIGNUP_IP_BLOCKED':
    case 'SIGNUP_EMAIL_BLOCKED':
    case 'SIGNUP_EMAIL_DOMAIN_BLOCKED':
      return 'userSuspension.signupBlocked';
    case 'WALLET_CHALLENGE_INVALID':
    case 'WALLET_SIGNUP_IN_PROGRESS':
      return 'authMetamaskButton.tryAgain';
    default:
      return 'authMetamaskButton.loginFailed';
  }
}
