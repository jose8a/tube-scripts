// mod-edit.js
// ─────────────────────────────────────────────────────────
// MODULE 4 — Playlist Editing
//
// Add videos to and remove videos from any playlist the
// authenticated user has write access to.
//
// IMPORTANT: This module requires the full OAuth scope:
//   authenticate('full')   // from auth.js
//
// Usage:
//   import { addVideo, removeVideo, moveVideo, batchAdd, batchRemove } from './mod-edit.js';
//
//   // Add a single video
//   const item = await addVideo(token, 'PLxxxxxxx', 'dQw4w9WgXcQ');
//
//   // Add at a specific position (0-based)
//   const item2 = await addVideo(token, 'PLxxxxxxx', 'dQw4w9WgXcQ', { position: 0 });
//
//   // Remove a video (requires the playlistItem ID, not the video ID)
//   await removeVideo(token, item.playlistItemId);
//
//   // Batch operations
//   const added = await batchAdd(token, 'PLxxxxxxx', ['vid1', 'vid2', 'vid3']);
//   await batchRemove(token, ['itemId1', 'itemId2']);
// ─────────────────────────────────────────────────────────

import { apiPost, apiDelete, apiGet } from './utils.js';
import { fetchPlaylistVideos } from './mod-videos.js';

/**
 * @typedef {object} AddedItem
 * @property {string} playlistItemId - The new playlistItem resource ID.
 * @property {string} videoId        - The video that was added.
 * @property {number} position       - The position it was inserted at.
 * @property {object} _raw           - Full API response resource.
 */

/**
 * Add a single video to a playlist.
 *
 * @param {string} token      - OAuth 2.0 access token (full scope).
 * @param {string} playlistId - Target playlist ID.
 * @param {string} videoId    - YouTube video ID to add.
 * @param {object} [options]
 * @param {number} [options.position] - Zero-based insert position. Omit to append.
 * @returns {Promise<AddedItem>}
 */
export async function addVideo(token, playlistId, videoId, options = {}) {
  const body = {
    snippet: {
      playlistId,
      resourceId: {
        kind: 'youtube#video',
        videoId,
      },
    },
  };

  if (typeof options.position === 'number') {
    body.snippet.position = options.position;
  }

  const data = await apiPost(token, '/playlistItems', { part: 'snippet' }, body);

  return {
    playlistItemId: data.id,
    videoId:        data.snippet?.resourceId?.videoId || videoId,
    position:       data.snippet?.position ?? null,
    _raw:           data,
  };
}

/**
 * Remove a video from a playlist.
 *
 * NOTE: You need the **playlistItem ID**, not the video ID.
 * Get it from `fetchPlaylistVideos()` → each item has `.playlistItemId`.
 *
 * @param {string} token
 * @param {string} playlistItemId - The playlistItem resource ID to delete.
 * @returns {Promise<void>}
 */
export async function removeVideo(token, playlistItemId) {
  await apiDelete(token, '/playlistItems', { id: playlistItemId });
}

/**
 * Remove a video from a playlist by video ID (convenience wrapper).
 *
 * This first looks up the playlistItem ID by scanning the playlist,
 * then deletes it. If the video appears multiple times, only the
 * first occurrence is removed.
 *
 * @param {string} token
 * @param {string} playlistId
 * @param {string} videoId
 * @returns {Promise<boolean>} True if found and removed, false if not found.
 */
export async function removeVideoById(token, playlistId, videoId) {
  const videos = await fetchPlaylistVideos(token, playlistId);
  const match = videos.find((v) => v.videoId === videoId);

  if (!match) return false;

  await removeVideo(token, match.playlistItemId);
  return true;
}

/**
 * Add multiple videos to a playlist in sequence.
 *
 * @param {string} token
 * @param {string} playlistId
 * @param {string[]} videoIds - Ordered list of video IDs.
 * @param {object} [options]
 * @param {number} [options.startPosition] - Position for the first video; subsequent videos follow.
 * @param {function} [options.onProgress] - Called with (index, total, addedItem) after each insert.
 * @param {number} [options.delayMs=200] - Delay between inserts to respect rate limits.
 * @returns {Promise<AddedItem[]>}
 */
export async function batchAdd(token, playlistId, videoIds, options = {}) {
  const { startPosition, onProgress, delayMs = 200 } = options;
  const results = [];

  for (let i = 0; i < videoIds.length; i++) {
    const pos = typeof startPosition === 'number' ? startPosition + i : undefined;
    const item = await addVideo(token, playlistId, videoIds[i], { position: pos });
    results.push(item);

    if (onProgress) onProgress(i, videoIds.length, item);

    // Small delay to avoid hitting rate limits on rapid inserts.
    if (i < videoIds.length - 1 && delayMs > 0) {
      await sleep(delayMs);
    }
  }

  return results;
}

/**
 * Remove multiple playlistItems in sequence.
 *
 * @param {string} token
 * @param {string[]} playlistItemIds
 * @param {object} [options]
 * @param {function} [options.onProgress] - Called with (index, total) after each deletion.
 * @param {number} [options.delayMs=200]
 * @returns {Promise<void>}
 */
export async function batchRemove(token, playlistItemIds, options = {}) {
  const { onProgress, delayMs = 200 } = options;

  for (let i = 0; i < playlistItemIds.length; i++) {
    await removeVideo(token, playlistItemIds[i]);

    if (onProgress) onProgress(i, playlistItemIds.length);

    if (i < playlistItemIds.length - 1 && delayMs > 0) {
      await sleep(delayMs);
    }
  }
}

/**
 * Check whether the authenticated user can edit a given playlist.
 * Attempts a lightweight metadata fetch and checks ownership.
 *
 * @param {string} token
 * @param {string} playlistId
 * @returns {Promise<{canEdit: boolean, reason?: string}>}
 */
export async function checkEditAccess(token, playlistId) {
  try {
    const data = await apiGet(token, '/playlists', {
      part: 'snippet,status',
      id: playlistId,
    });

    if (!data.items || data.items.length === 0) {
      return { canEdit: false, reason: 'Playlist not found or not accessible.' };
    }

    // If the API returned it with the authenticated token and it's the
    // user's own playlist, editing should work. The API doesn't expose
    // a direct "canEdit" flag, but ownership is the key factor.
    const pl = data.items[0];
    const mineCheck = await apiGet(token, '/channels', { part: 'id', mine: 'true' });
    const myChannelId = mineCheck.items?.[0]?.id;

    if (pl.snippet?.channelId === myChannelId) {
      return { canEdit: true };
    }

    return {
      canEdit: false,
      reason: 'Playlist belongs to a different channel. Switch to that channel\'s token to edit.',
    };
  } catch (err) {
    return { canEdit: false, reason: err.message };
  }
}

// ── Internal ────────────────────────────────────────────

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}
