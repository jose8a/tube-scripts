// auth.js
// ─────────────────────────────────────────────────────────
// OAuth 2.0 authentication via Google Identity Services.
//
// Usage:
//   import { authenticate } from './auth.js';
//   const token = await authenticate();          // read-only
//   const token = await authenticate('full');     // read + write
// ─────────────────────────────────────────────────────────

import { CLIENT_ID, SCOPES } from './config.js';

/**
 * Prompt the user to sign in and grant YouTube API access.
 *
 * Uses the Google Identity Services (GIS) "token" flow which
 * returns a short-lived access token directly in the browser
 * without a backend.
 *
 * @param {'readonly' | 'full'} [level='readonly']
 *   - 'readonly' requests youtube.readonly (modules 1-3).
 *   - 'full' requests youtube (module 4 — editing).
 * @returns {Promise<string>} A valid OAuth 2.0 access token.
 */
export function authenticate(level = 'readonly') {
  const scope = level === 'full' ? SCOPES.FULL : SCOPES.READONLY;

  return new Promise((resolve, reject) => {
    if (typeof google === 'undefined' || !google.accounts) {
      return reject(
        new Error(
          'Google Identity Services library not loaded. ' +
          'Add <script src="https://accounts.google.com/gsi/client"></script> to your page.'
        )
      );
    }

    const client = google.accounts.oauth2.initTokenClient({
      client_id: CLIENT_ID,
      scope,
      callback: (tokenResponse) => {
        if (tokenResponse.error) {
          return reject(new Error(`OAuth error: ${tokenResponse.error}`));
        }
        resolve(tokenResponse.access_token);
      },
      error_callback: (err) => {
        reject(new Error(`OAuth flow failed: ${err.message || JSON.stringify(err)}`));
      },
    });

    // Opens the Google consent popup.
    client.requestAccessToken();
  });
}

/**
 * Revoke an existing token (useful for "sign out" flows).
 *
 * @param {string} token - The access token to revoke.
 * @returns {Promise<void>}
 */
export function revokeToken(token) {
  return new Promise((resolve) => {
    google.accounts.oauth2.revoke(token, () => resolve());
  });
}
