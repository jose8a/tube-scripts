// utils.js
// ─────────────────────────────────────────────────────────
// Shared helpers used across all modules.
// ─────────────────────────────────────────────────────────

import { API_BASE, MAX_RESULTS_PER_PAGE } from './config.js';

/**
 * Make an authenticated GET request to the YouTube Data API.
 *
 * @param {string} token  - OAuth 2.0 access token.
 * @param {string} endpoint - API path relative to API_BASE (e.g. '/channels').
 * @param {Record<string, string>} params - Query-string parameters.
 * @returns {Promise<object>} Parsed JSON response body.
 * @throws {Error} On non-2xx status.
 */
export async function apiGet(token, endpoint, params = {}) {
  const url = new URL(`${API_BASE}${endpoint}`);
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null) url.searchParams.set(k, v);
  }

  const res = await fetch(url.toString(), {
    headers: { Authorization: `Bearer ${token}` },
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(
      `YouTube API error ${res.status} on ${endpoint}: ${body}`
    );
  }

  return res.json();
}

/**
 * Make an authenticated POST request (for insert operations).
 *
 * @param {string} token
 * @param {string} endpoint
 * @param {Record<string, string>} queryParams
 * @param {object} body - JSON request body.
 * @returns {Promise<object>}
 */
export async function apiPost(token, endpoint, queryParams = {}, body = {}) {
  const url = new URL(`${API_BASE}${endpoint}`);
  for (const [k, v] of Object.entries(queryParams)) {
    if (v !== undefined && v !== null) url.searchParams.set(k, v);
  }

  const res = await fetch(url.toString(), {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(
      `YouTube API error ${res.status} on POST ${endpoint}: ${text}`
    );
  }

  return res.json();
}

/**
 * Make an authenticated DELETE request.
 *
 * @param {string} token
 * @param {string} endpoint
 * @param {Record<string, string>} queryParams
 * @returns {Promise<void>}
 */
export async function apiDelete(token, endpoint, queryParams = {}) {
  const url = new URL(`${API_BASE}${endpoint}`);
  for (const [k, v] of Object.entries(queryParams)) {
    if (v !== undefined && v !== null) url.searchParams.set(k, v);
  }

  const res = await fetch(url.toString(), {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(
      `YouTube API error ${res.status} on DELETE ${endpoint}: ${text}`
    );
  }
}

/**
 * Auto-paginate a YouTube API list endpoint.
 *
 * Calls the endpoint repeatedly, following `nextPageToken`, and collects
 * every item into a single flat array.
 *
 * @param {string} token
 * @param {string} endpoint
 * @param {Record<string, string>} params - Base query params (without pageToken / maxResults).
 * @param {object} [options]
 * @param {number} [options.maxPages=100] - Safety cap to prevent runaway pagination.
 * @param {function} [options.onPage] - Optional callback invoked with each page's response.
 * @returns {Promise<object[]>} Concatenated `items` arrays from every page.
 */
export async function paginateAll(token, endpoint, params = {}, options = {}) {
  const { maxPages = 100, onPage } = options;
  const allItems = [];
  let pageToken = undefined;
  let page = 0;

  do {
    const data = await apiGet(token, endpoint, {
      ...params,
      maxResults: String(MAX_RESULTS_PER_PAGE),
      ...(pageToken ? { pageToken } : {}),
    });

    if (onPage) onPage(data, page);

    if (data.items) {
      allItems.push(...data.items);
    }

    pageToken = data.nextPageToken;
    page++;
  } while (pageToken && page < maxPages);

  return allItems;
}

/**
 * Chunk an array into smaller arrays of a given size.
 * Useful for batching video ID lookups (API accepts max 50 IDs per call).
 *
 * @param {any[]} arr
 * @param {number} size
 * @returns {any[][]}
 */
export function chunk(arr, size) {
  const chunks = [];
  for (let i = 0; i < arr.length; i += size) {
    chunks.push(arr.slice(i, i + size));
  }
  return chunks;
}
