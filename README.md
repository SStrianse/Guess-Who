# Guess WHO?

Class Guess WHO? board game. Created by Sean · Idea credits to Vishy.

Play online with a 4-letter room code, pass one device, or flip cards solo on the freeboard. Ranked games update the Live Leaderboard. Unranked games do not. The original slide records stay on the Original Slides Archive tab.

## Local

```bash
npm install
env -u DATABASE_URL npm run dev
```

The app uses Postgres when `DATABASE_URL` is set, and a local PGlite database otherwise.
