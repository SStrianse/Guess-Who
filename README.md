# Guess WHO?

Class Guess WHO? board game. SenStudio · Credit to Vishy for the idea.

Play online by creating a room or requesting to join an open room from the join lobby, pass one device, or flip cards solo on the freeboard. A 4-letter code still joins a room directly. Ranked games update the Live Leaderboard. Unranked games do not. The original slide records stay on the Original Slides Archive tab. Everyone in the lobby can use the public lobby chat. The Online sidebar shows who is on the site right now.

## Local

```bash
npm install
env -u DATABASE_URL npm run dev
```

The app uses Postgres when `DATABASE_URL` is set, and a local PGlite database otherwise.

## GitHub Pages

Play the game at [https://sstrianse.github.io/Guess-Who/](https://sstrianse.github.io/Guess-Who/). Online rooms, chat, presence, and the leaderboard use `https://docccc.apps.grok.bot`.

```bash
npm install
npm run build:pages
```
