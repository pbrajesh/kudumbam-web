// Values that are safe to ship to the browser. Never put a secret (such as the Google client secret) here.
export const environment = {
  /** Name shown in the header, sign-in screen and browser tab. */
  appName: 'Kudumbam',
  /** Email for privacy questions and account-removal requests, shown on the privacy page. Empty: not shown. */
  privacyContact: '',
  /** Where the API server is. Empty: same origin, which in development is the Angular proxy to localhost:3000. */
  apiUrl: '',
};
