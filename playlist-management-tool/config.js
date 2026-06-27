// config.js
// ─────────────────────────────────────────────────────────
// Shared configuration for the YouTube Playlist Toolkit.
// Replace CLIENT_ID with your own Google Cloud OAuth 2.0
// Web-application client ID.
// ─────────────────────────────────────────────────────────

export const CLIENT_ID = 'YOUR_CLIENT_ID.apps.googleusercontent.com';

export const API_BASE = 'https://www.googleapis.com/youtube/v3';

// Scopes -----------------------------------------------------------------
// READONLY is enough for modules 1-3.
// FULL is required for module 4 (playlist editing).
export const SCOPES = {
  READONLY: 'https://www.googleapis.com/auth/youtube.readonly',
  FULL:     'https://www.googleapis.com/auth/youtube',
};

// Pagination defaults ----------------------------------------------------
export const MAX_RESULTS_PER_PAGE = 50;   // API maximum per request
