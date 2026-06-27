# YouTube Playlist Toolkit

A modular vanilla JavaScript toolkit for managing YouTube playlists across accounts, channels, and sub-channels via the YouTube Data API v3.

## Architecture

```
yt-playlist-toolkit/
├── auth.js              # OAuth 2.0 authentication (shared by all modules)
├── config.js            # API keys, scopes, shared constants
├── mod-playlists.js     # Module 1: Fetch all playlists across channels
├── mod-videos.js        # Module 2: Fetch video data for a given playlist
├── mod-channels.js      # Module 3: Fetch sub-channel / brand account data
├── mod-edit.js          # Module 4: Add/remove videos from playlists
├── utils.js             # Shared helpers (pagination, error handling, etc.)
└── index.html           # Optional demo harness
```

## Prerequisites

1. A **Google Cloud project** with the **YouTube Data API v3** enabled.
2. An **OAuth 2.0 Client ID** (Web application type) with your origin in Authorized JavaScript origins.
3. The Google Identity Services (GIS) library loaded in your page.

## Quick Start

```html
<script src="https://accounts.google.com/gsi/client"></script>
<script type="module">
  import { authenticate } from './auth.js';
  import { fetchAllPlaylists } from './mod-playlists.js';

  const token = await authenticate();
  const playlists = await fetchAllPlaylists(token);
  console.log(playlists);
</script>
```

## Modules

| Module | Purpose | Key Export |
|--------|---------|-----------|
| `auth.js` | OAuth 2.0 token acquisition | `authenticate()` |
| `mod-playlists.js` | List every playlist (owned + saved) across all channels | `fetchAllPlaylists(token)` |
| `mod-videos.js` | Get full video metadata for a playlist | `fetchPlaylistVideos(token, playlistId)` |
| `mod-channels.js` | List all channels/brand accounts under the Google account | `fetchAllChannels(token)` |
| `mod-edit.js` | Add/remove videos from any writable playlist | `addVideo(token, playlistId, videoId)`, `removeVideo(token, playlistItemId)` |

## API Scopes Used

- `https://www.googleapis.com/auth/youtube.readonly` — reading playlists, videos, channels
- `https://www.googleapis.com/auth/youtube` — editing playlists (module 4 only)

## Rate Limits & Quotas

The YouTube Data API v3 has a default quota of **10,000 units/day**. Each `list` call costs 1 unit; `insert`/`delete` cost 50 units each. The toolkit paginates automatically but be mindful of large accounts.
