import { sql } from "./db";
import { cleanName, nameKey } from "./characters";
import type { LeaderboardRow } from "./types";

type DbRow = {
  id: string;
  name: string;
  wins: number;
  losses: number;
  ties: number;
  games_played: number;
};

function toRow(row: DbRow): LeaderboardRow {
  const games = Number(row.games_played);
  const wins = Number(row.wins);
  return {
    id: row.id,
    name: row.name,
    wins,
    losses: Number(row.losses),
    ties: Number(row.ties),
    gamesPlayed: games,
    winPct: games === 0 ? 0 : wins / games,
  };
}

export async function listLiveLeaderboard(): Promise<LeaderboardRow[]> {
  const rows = await sql<DbRow>(
    "select id, name, wins, losses, ties, games_played from live_leaderboard order by wins desc, games_played desc, name asc",
  );
  return rows.map(toRow);
}

export async function listSlidesArchive(): Promise<LeaderboardRow[]> {
  const rows = await sql<DbRow>(
    "select id, name, wins, losses, ties, games_played from slides_archive order by wins desc, games_played desc, name asc",
  );
  return rows.map(toRow);
}

async function findOrCreateLive(name: string): Promise<DbRow> {
  const cleaned = cleanName(name);
  const key = nameKey(cleaned);
  if (!key) throw new Error("Name required");
  const existing = await sql<DbRow>(
    "select id, name, wins, losses, ties, games_played from live_leaderboard where name_key = $1",
    [key],
  );
  if (existing[0]) return existing[0];
  const id = `live_${key.replace(/[^a-z0-9]+/g, "-").slice(0, 40)}_${Math.random().toString(36).slice(2, 8)}`;
  const inserted = await sql<DbRow>(
    `insert into live_leaderboard (id, name, name_key, wins, losses, ties, games_played)
     values ($1, $2, $3, 0, 0, 0, 0)
     on conflict (name_key) do update set name = live_leaderboard.name
     returning id, name, wins, losses, ties, games_played`,
    [id, cleaned, key],
  );
  return inserted[0];
}

export async function recordMatch(opts: {
  gameId: string;
  roomCode?: string | null;
  mode: string;
  playerA: string;
  playerB: string;
  outcome: "a" | "b" | "tie";
}): Promise<boolean> {
  const inserted = await sql<{ game_id: string }>(
    `insert into match_results (game_id, room_code, mode, player_a, player_b, outcome)
     values ($1, $2, $3, $4, $5, $6)
     on conflict (game_id) do nothing
     returning game_id`,
    [opts.gameId, opts.roomCode ?? null, opts.mode, cleanName(opts.playerA), cleanName(opts.playerB), opts.outcome],
  );
  if (!inserted[0]) return false;

  const a = await findOrCreateLive(opts.playerA);
  const b = await findOrCreateLive(opts.playerB);

  if (opts.outcome === "tie") {
    await sql(
      `update live_leaderboard set ties = ties + 1, games_played = games_played + 1 where id = $1`,
      [a.id],
    );
    await sql(
      `update live_leaderboard set ties = ties + 1, games_played = games_played + 1 where id = $1`,
      [b.id],
    );
  } else {
    const winner = opts.outcome === "a" ? a : b;
    const loser = opts.outcome === "a" ? b : a;
    await sql(
      `update live_leaderboard set wins = wins + 1, games_played = games_played + 1 where id = $1`,
      [winner.id],
    );
    await sql(
      `update live_leaderboard set losses = losses + 1, games_played = games_played + 1 where id = $1`,
      [loser.id],
    );
  }
  return true;
}
