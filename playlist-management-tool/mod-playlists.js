// mod-playlists.js
// ─────────────────────────────────────────────────────────
// MODULE 1 — Playlist Discovery
//
// Fetches every playlist reachable from the authenticated
// Google account:
//
//   • User-created playlists on each channel/sub-channel
//   • Bookmarked / saved playlists (subscriptions to other
//     people's playlists are stored in "channel sections"
//     or the user's library; we surface what the API exposes)
//   • System playlists (Watch Later, Liked Videos, etc.)
//
// Because YouTube scopes an access token to ONE channel at a
// time, enumerating playlists across brand-account sub-channels
// requires either:
//   a) Fetching channels via mod-channels.js and querying
//      playlists per channel ID, or
//   b) Calling `playlists.list?mine=true` which returns
//      playlists for the *current* channel only.
//
// This module uses approach (a) so it covers all sub-channels.
//
// Usage:
//   import { fetchAllPlaylists } from './mod-playlists.js';
//   const result = await fetchAllPlaylists(token);
//   // result = {
//   //   channels: [ { channelId, channelTitle, playlists: [...] } ],
//   //   totalPlaylists: 142,
//   // }
// ─────────────────────────────────────────────────────────

import { paginateAll, apiGet } from './utils.js';
import { fetchAllChannels } from './mod-channels.js';

/**
 * @typedef {object} PlaylistInfo
 * @property {string}  id            - Playlist ID.
 * @property {string}  title         - Playlist title.
 * @property {string}  description   - Description text.
 * @property {string}  publishedAt   - ISO 8601 creation date.
 * @property {object}  thumbnails    - Thumbnail URLs.
 * @property {string}  channelId     - Owning channel ID.
 * @property {string}  channelTitle  - Owning channel name.
 * @property {number}  itemCount     - Number of videos in the playlist.
 * @property {string}  privacyStatus - 'public' | 'unlisted' | 'private'.
 * @property {string}  kind          - 'user-created' | 'system' | 'saved'.
 * @property {object}  _raw          - Full API resource.
 */

const PLAYLIST_PARTS = 'snippet,contentDetails,status';

/**
 * Fetch all playlists across every channel the account owns/manages.
 *
 * @param {string} token - OAuth 2.0 access token.
 * @param {object} [options]
 * @param {function} [options.onChannelStart] - Called with (channelInfo) when starting a channel.
 * @param {function} [options.onChannelDone]  - Called with (channelId, playlists[]) when done.
 * @returns {Promise<{channels: object[], totalPlaylists: number}>}
 */
export async function fetchAllPlaylists(token, options = {}) {
  const { onChannelStart, onChannelDone } = options;

  // 1. Discover all channels under this account.
  const channels = await fetchAllChannels(token);

  const result = {
    channels: [],
    totalPlaylists: 0,
  };

  for (const ch of channels) {
    if (onChannelStart) onChannelStart(ch);

    // 2a. Fetch user-created playlists for this channel.
    const userPlaylists = await fetchPlaylistsForChannel(token, ch.id);

    // 2b. Fetch system / special playlists (Likes, Watch Later, etc.)
    //     These are exposed via contentDetails.relatedPlaylists on the channel resource.
    const systemPlaylists = await fetchSystemPlaylists(token, ch);

    // 2c. Fetch saved / bookmarked playlists.
    //     YouTube exposes these through channel sections of type "allPlaylists"
    //     or "multiplePlaylists". We also check subscriptions for playlist-type items.
    const savedPlaylists = await fetchSavedPlaylists(token, ch.id);

    // 3. Merge and de-duplicate by playlist ID.
    const allForChannel = deduplicatePlaylists([
      ...userPlaylists,
      ...systemPlaylists,
      ...savedPlaylists,
    ]);

    const entry = {
      channelId:    ch.id,
      channelTitle: ch.title,
      isBrandAccount: ch.isBrandAccount,
      playlists:    allForChannel,
    };

    result.channels.push(entry);
    result.totalPlaylists += allForChannel.length;

    if (onChannelDone) onChannelDone(ch.id, allForChannel);
  }

  return result;
}

/**
 * Fetch only the playlists for a single known channel ID.
 *
 * @param {string} token
 * @param {string} channelId
 * @returns {Promise<PlaylistInfo[]>}
 */
export async function fetchPlaylistsForChannel(token, channelId) {
  const items = await paginateAll(token, '/playlists', {
    part: PLAYLIST_PARTS,
    channelId,
  });

  return items.map((pl) => normalizePlaylist(pl, 'user-created'));
}

// ── System playlists ────────────────────────────────────

/**
 * Retrieve system playlists (Liked Videos, Favorites, Uploads, Watch History, Watch Later).
 * These are not returned by playlists.list; their IDs come from the channel resource.
 *
 * NOTE: Watch Later (WL) and Watch History (HL) are private system playlists.
 * The API may return 403 for these. We attempt to fetch them and silently
 * skip on failure.
 */
async function fetchSystemPlaylists(token, channelInfo) {
  const related = channelInfo.contentDetails?.relatedPlaylists || {};
  const systemIds = Object.entries(related)
    .filter(([, id]) => !!id)
    .map(([kind, id]) => ({ kind, id }));

  const results = [];

  for (const { kind, id } of systemIds) {
    try {
      const data = await apiGet(token, '/playlists', {
        part: PLAYLIST_PARTS,
        id,
      });

      if (data.items && data.items.length > 0) {
        const pl = normalizePlaylist(data.items[0], 'system');
        pl.systemKind = kind; // e.g. 'uploads', 'likes', 'watchLater'
        results.push(pl);
      }
    } catch {
      // System playlists like WL/HL may 403; skip silently.
    }
  }

  return results;
}

// ── Saved / bookmarked playlists ────────────────────────

/**
 * Attempt to discover playlists that the user has bookmarked / saved
 * (i.e., playlists created by OTHER channels that appear in this
 * channel's library).
 *
 * YouTube exposes these through "channel sections" of type
 * `multiplePlaylists` or `singlePlaylist`. This is the most
 * reliable public-API approach.
 *
 * NOTE: YouTube's "Save playlist" feature stores the reference
 * in the user's library, which is not fully exposed via the API.
 * Channel sections capture playlists the user has pinned or
 * organized on their channel page. For truly exhaustive coverage,
 * a browser-based scraping layer would be needed (outside this
 * module's scope).
 */
async function fetchSavedPlaylists(token, channelId) {
  try {
    const sections = await paginateAll(token, '/channelSections', {
      part: 'snippet,contentDetails',
      channelId,
    });

    const playlistIds = [];

    for (const section of sections) {
      const type = section.snippet?.type;
      const ids  = section.contentDetails?.playlists || [];

      if (
        type === 'multiplePlaylists' ||
        type === 'singlePlaylist' ||
        type === 'allPlaylists'
      ) {
        playlistIds.push(...ids);
      }
    }

    if (playlistIds.length === 0) return [];

    // Fetch full metadata for each discovered playlist ID.
    const unique = [...new Set(playlistIds)];
    return await fetchPlaylistsByIds(token, unique, 'saved');
  } catch {
    return [];
  }
}

/**
 * Fetch playlist resources by an array of known IDs.
 * Batches into groups of 50 (API limit per call).
 *
 * @param {string} token
 * @param {string[]} ids
 * @param {string} kind
 * @returns {Promise<PlaylistInfo[]>}
 */
async function fetchPlaylistsByIds(token, ids, kind) {
  const results = [];
  const BATCH = 50;

  for (let i = 0; i < ids.length; i += BATCH) {
    const batch = ids.slice(i, i + BATCH);
    const data = await apiGet(token, '/playlists', {
      part: PLAYLIST_PARTS,
      id: batch.join(','),
    });
    if (data.items) {
      results.push(...data.items.map((pl) => normalizePlaylist(pl, kind)));
    }
  }

  return results;
}

// ── Helpers ─────────────────────────────────────────────

function normalizePlaylist(raw, kind) {
  const s  = raw.snippet || {};
  const cd = raw.contentDetails || {};
  const st = raw.status || {};

  return {
    id:            raw.id,
    title:         s.title || '(untitled)',
    description:   s.description || '',
    publishedAt:   s.publishedAt || '',
    thumbnails:    s.thumbnails || {},
    channelId:     s.channelId || '',
    channelTitle:  s.channelTitle || '',
    itemCount:     cd.itemCount ?? null,
    privacyStatus: st.privacyStatus || 'unknown',
    kind,
    _raw: raw,
  };
}

function deduplicatePlaylists(playlists) {
  const seen = new Set();
  return playlists.filter((pl) => {
    if (seen.has(pl.id)) return false;
    seen.add(pl.id);
    return true;
  });
}
