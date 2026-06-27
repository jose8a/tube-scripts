// mod-videos.js
// ─────────────────────────────────────────────────────────
// MODULE 2 — Playlist Video Fetcher
//
// Given one or more playlist IDs, returns the full JSON data
// for every video in those playlists.
//
// Two-step process:
//   1. playlistItems.list → gets videoId + position + metadata
//   2. videos.list        → gets full video details (duration,
//      tags, stats, captions, topicDetails, etc.)
//
// Usage:
//   import { fetchPlaylistVideos } from './mod-videos.js';
//   const videos = await fetchPlaylistVideos(token, 'PLxxxxxxx');
//   // videos = [ { videoId, title, duration, statistics, ... }, ... ]
//
//   // Or for multiple playlists at once:
//   import { fetchVideosForPlaylists } from './mod-videos.js';
//   const map = await fetchVideosForPlaylists(token, ['PLaaa', 'PLbbb']);
//   // map = { PLaaa: [...], PLbbb: [...] }
// ─────────────────────────────────────────────────────────

import { paginateAll, apiGet, chunk } from './utils.js';

/**
 * @typedef {object} VideoInfo
 * @property {string}  videoId        - YouTube video ID.
 * @property {string}  playlistItemId - The playlistItem resource ID (needed for removal).
 * @property {number}  position       - Zero-based position in the playlist.
 * @property {string}  title
 * @property {string}  description
 * @property {string}  publishedAt    - Video publish date.
 * @property {string}  addedAt        - When the video was added to this playlist.
 * @property {object}  thumbnails
 * @property {string}  channelId      - Uploader's channel ID.
 * @property {string}  channelTitle   - Uploader's channel name.
 * @property {string}  duration       - ISO 8601 duration (e.g. PT4M13S).
 * @property {number}  durationSeconds - Duration in seconds.
 * @property {object}  statistics     - viewCount, likeCount, commentCount.
 * @property {string[]} tags          - Video tags.
 * @property {string}  categoryId
 * @property {string}  defaultLanguage
 * @property {string}  privacyStatus
 * @property {boolean} isUnavailable  - True if the video was deleted/private.
 * @property {object}  _rawItem       - Raw playlistItem resource.
 * @property {object}  _rawVideo      - Raw video resource (null if unavailable).
 */

const VIDEO_PARTS = 'snippet,contentDetails,statistics,status,topicDetails';

/**
 * Fetch full video data for every item in a single playlist.
 *
 * @param {string} token - OAuth 2.0 access token.
 * @param {string} playlistId - The playlist to read.
 * @param {object} [options]
 * @param {function} [options.onPage] - Progress callback per page of playlistItems.
 * @returns {Promise<VideoInfo[]>}
 */
export async function fetchPlaylistVideos(token, playlistId, options = {}) {
  // Step 1: Get all playlistItem resources (lightweight).
  const items = await paginateAll(token, '/playlistItems', {
    part: 'snippet,contentDetails,status',
    playlistId,
  }, { onPage: options.onPage });

  if (items.length === 0) return [];

  // Step 2: Collect videoIds and batch-fetch full video resources.
  const videoIdMap = new Map(); // videoId → playlistItem(s)
  for (const item of items) {
    const vid = item.contentDetails?.videoId;
    if (vid) {
      if (!videoIdMap.has(vid)) videoIdMap.set(vid, []);
      videoIdMap.get(vid).push(item);
    }
  }

  const videoDetails = await batchFetchVideos(token, [...videoIdMap.keys()]);

  // Step 3: Merge playlistItem data with full video data.
  const results = [];
  for (const item of items) {
    const vid = item.contentDetails?.videoId;
    const videoResource = vid ? videoDetails.get(vid) || null : null;
    results.push(mergeItemAndVideo(item, videoResource));
  }

  return results;
}

/**
 * Convenience: fetch videos for multiple playlists.
 *
 * @param {string} token
 * @param {string[]} playlistIds
 * @returns {Promise<Record<string, VideoInfo[]>>}
 */
export async function fetchVideosForPlaylists(token, playlistIds) {
  const result = {};
  for (const plId of playlistIds) {
    result[plId] = await fetchPlaylistVideos(token, plId);
  }
  return result;
}

// ── Internal helpers ────────────────────────────────────

/**
 * Batch-fetch full video resources for up to thousands of video IDs.
 * The API accepts max 50 IDs per call, so we chunk accordingly.
 *
 * @returns {Promise<Map<string, object>>} Map of videoId → raw video resource.
 */
async function batchFetchVideos(token, videoIds) {
  const map = new Map();
  const batches = chunk(videoIds, 50);

  for (const batch of batches) {
    const data = await apiGet(token, '/videos', {
      part: VIDEO_PARTS,
      id: batch.join(','),
    });

    for (const v of data.items || []) {
      map.set(v.id, v);
    }
  }

  return map;
}

/**
 * Merge a playlistItem resource with its corresponding video resource.
 */
function mergeItemAndVideo(item, video) {
  const s  = item.snippet || {};
  const cd = item.contentDetails || {};
  const st = item.status || {};

  const isUnavailable = !video || st.privacyStatus === 'privacyStatusUnspecified';

  const vs  = video?.snippet || {};
  const vcd = video?.contentDetails || {};
  const vst = video?.statistics || {};
  const vstatus = video?.status || {};

  return {
    videoId:         cd.videoId || null,
    playlistItemId:  item.id,
    position:        s.position ?? null,
    title:           s.title || '(unavailable)',
    description:     vs.description ?? s.description ?? '',
    publishedAt:     vs.publishedAt || '',
    addedAt:         cd.videoPublishedAt || s.publishedAt || '',
    thumbnails:      vs.thumbnails || s.thumbnails || {},
    channelId:       vs.channelId || '',
    channelTitle:    vs.channelTitle || '',
    duration:        vcd.duration || null,
    durationSeconds: parseDuration(vcd.duration),
    statistics: {
      viewCount:    Number(vst.viewCount || 0),
      likeCount:    Number(vst.likeCount || 0),
      commentCount: Number(vst.commentCount || 0),
    },
    tags:            vs.tags || [],
    categoryId:      vs.categoryId || '',
    defaultLanguage: vs.defaultLanguage || vs.defaultAudioLanguage || '',
    privacyStatus:   vstatus.privacyStatus || st.privacyStatus || 'unknown',
    isUnavailable,
    _rawItem:  item,
    _rawVideo: video || null,
  };
}

/**
 * Convert ISO 8601 duration (PT1H2M3S) to total seconds.
 *
 * @param {string|null} iso
 * @returns {number|null}
 */
function parseDuration(iso) {
  if (!iso) return null;
  const match = iso.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!match) return null;
  const h = parseInt(match[1] || '0', 10);
  const m = parseInt(match[2] || '0', 10);
  const s = parseInt(match[3] || '0', 10);
  return h * 3600 + m * 60 + s;
}
