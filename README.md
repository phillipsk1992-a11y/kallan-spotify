# kallan-spotify

Small serverless API behind the live lines on kallanphillips.com. Hosted on Vercel (project `kallan-spotify`) at kallan-spotify.vercel.app; pushing to `main` puts changes live.

- `api/now-playing.js`: what's playing on Spotify (needs `SPOTIFY_CLIENT_ID`, `SPOTIFY_CLIENT_SECRET`, `SPOTIFY_REFRESH_TOKEN` in Vercel)
- `api/letterboxd.js`: latest film watched
- `api/goodreads.js`: current or latest book

The woodshed practice log app that used to live here was archived on 15 Dec 2026; its code is in the history before commit 6e18c5a.
