# Guess WHO?

Class Guess WHO? board game, made by Vishy.

Play online with a 4-letter room code, pass one device, or flip cards solo on the freeboard. The leaderboard starts with the class records from the original slides.

## Local

```bash
npm install
env -u DATABASE_URL npm run dev
```

The app uses Postgres when `DATABASE_URL` is set, and a local PGlite database otherwise.
