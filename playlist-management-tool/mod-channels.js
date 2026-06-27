// mod-channels.js
// ─────────────────────────────────────────────────────────
// MODULE 3 — Channel Discovery
//
// Returns all YouTube channels (main channel + brand account
// sub-channels) accessible under the authenticated Google
// account.
//
// YouTube's account model:
//   Google Account (email)
//     ├── Main channel (personal, may or may not exist)
//     ├── Brand Account channel A
//     ├── Brand Account channel B
//     └── ...
//
// The `channels.list?mine=true` endpoint only returns the
// channel that the *current* access token is scoped to.
// To discover all brand-account channels the user manages,
// we also call `channels.list?managedByMe=true`.
//
// Usage:
//   import { fetchAllChannels } from './mod-channels.js';
//   const channels = await fetchAllChannels(token);
//   // channels = [ { id, title, customUrl, thumbnails, ... }, ... ]
// ─────────────────────────────────────────────────────────

import { paginateAll, apiGet } from './utils.js';

/**
 * @typedef {object} ChannelInfo
 * @property {string}  id             - YouTube channel ID (UC...).
 * @property {string}  title          - Channel display name.
 * @property {string}  [customUrl]    - Custom URL handle (e.g. @handle).
 * @property {string}  description    - Channel description.
 * @property {string}  publishedAt    - ISO 8601 creation date.
 * @property {object}  thumbnails     - Thumbnail URLs at various sizes.
 * @property {object}  statistics     - Subscriber count, video count, view count.
 * @property {object}  contentDetails - Related playlist IDs (uploads, likes, etc.).
 * @property {boolean} isMine         - True if this is the "primary" channel for the token.
 * @property {boolean} isBrandAccount - True if discovered via managedByMe.
 * @property {object}  _raw           - The unmodified API resource for advanced use.
 */

const CHANNEL_PARTS = 'snippet,statistics,contentDetails,brandingSettings,status';

/**
 * Fetch all channels the authenticated user owns or manages.
 *
 * @param {string} token - OAuth 2.0 access token.
 * @returns {Promise<ChannelInfo[]>} De-duplicated array of channel objects.
 */
export async function fetchAllChannels(token) {
  // 1. Get the "mine" channel (the one the token is currently scoped to).
  const mineData = await apiGet(token, '/channels', {
    part: CHANNEL_PARTS,
    mine: 'true',
  });

  const mineItems = (mineData.items || []).map((ch) =>
    normalizeChannel(ch, { isMine: true, isBrandAccount: false })
  );

  // 2. Get every channel the user *manages* (brand accounts).
  //    This can return multiple pages for accounts with many brand channels.
  const managedItems = await paginateAll(token, '/channels', {
    part: CHANNEL_PARTS,
    managedByMe: 'true',
  });

  const managedNormalized = managedItems.map((ch) =>
    normalizeChannel(ch, { isMine: false, isBrandAccount: true })
  );

  // 3. De-duplicate (the "mine" channel may also appear in managedByMe).
  const seen = new Set();
  const merged = [];

  for (const ch of [...mineItems, ...managedNormalized]) {
    if (!seen.has(ch.id)) {
      seen.add(ch.id);
      merged.push(ch);
    }
  }

  return merged;
}

/**
 * Fetch a single channel by its ID.
 * Useful when you already know a channel ID and want its metadata.
 *
 * @param {string} token
 * @param {string} channelId
 * @returns {Promise<ChannelInfo|null>}
 */
export async function fetchChannelById(token, channelId) {
  const data = await apiGet(token, '/channels', {
    part: CHANNEL_PARTS,
    id: channelId,
  });

  if (!data.items || data.items.length === 0) return null;
  return normalizeChannel(data.items[0], { isMine: false, isBrandAccount: false });
}

// ── internal helpers ────────────────────────────────────

/**
 * Shape a raw API channel resource into our ChannelInfo format.
 */
function normalizeChannel(raw, flags) {
  const s = raw.snippet || {};
  const st = raw.statistics || {};
  const cd = raw.contentDetails || {};

  return {
    id:             raw.id,
    title:          s.title || '',
    customUrl:      s.customUrl || null,
    description:    s.description || '',
    publishedAt:    s.publishedAt || '',
    thumbnails:     s.thumbnails || {},
    statistics: {
      viewCount:       Number(st.viewCount || 0),
      subscriberCount: Number(st.subscriberCount || 0),
      videoCount:      Number(st.videoCount || 0),
      hiddenSubscriberCount: st.hiddenSubscriberCount || false,
    },
    contentDetails: {
      relatedPlaylists: cd.relatedPlaylists || {},
    },
    isMine:         flags.isMine,
    isBrandAccount: flags.isBrandAccount,
    _raw:           raw,
  };
}
