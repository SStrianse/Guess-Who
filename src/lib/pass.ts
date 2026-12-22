import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { CHARACTER_IDS, cleanName, guessLimit } from "./characters";
import { sql } from "./db";
import { recordMatch } from "./leaderboard";

type PassRow = {
  id: string;
  token_hash: string;
  player_a: string;
  player_b: string;
  secret_a: string | null;
  secret_b: string | null;
  status: string;
  ranked: boolean;
  guesses_a: number;
  guesses_b: number;
  redemption: boolean;
  turn_seat: number;
  guess_locked_a: boolean;
  guess_locked_b: boolean;
};

export type PassGuessResult = {
  winner: 0 | 1 | "tie" | null;
  correct: boolean;
  finished: boolean;
  guessesLeft: number;
  redemption: boolean;
};

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function tokensMatch(token: string, hash: string): boolean {
  const left = Buffer.from(hashToken(token));
  const right = Buffer.from(hash);
  return left.length === right.length && timingSafeEqual(left, right);
}

async function loadMatch(id: string, token: string): Promise<PassRow> {
  const rows = await sql<PassRow>(
    `select id, token_hash, player_a, player_b, secret_a, secret_b, status, ranked, guesses_a, guesses_b,
            redemption, turn_seat, guess_locked_a, guess_locked_b
     from pass_matches where id = $1`,
    [id],
  );
  const row = rows[0];
  if (!row || !tokensMatch(token, row.token_hash)) {
    throw Object.assign(new Error("Pass and play match not found"), { status: 403 });
  }
  return row;
}

function locked(match: PassRow, seat: number): boolean {
  return seat === 0 ? Boolean(match.guess_locked_a) : Boolean(match.guess_locked_b);
}

export async function startPassMatch(
  playerA: string,
  playerB: string,
  ranked = true,
): Promise<{ matchId: string; token: string; ranked: boolean; guessLimit: number }> {
  const a = cleanName(playerA);
  const b = cleanName(playerB);
  if (!a || !b) throw Object.assign(new Error("Both players need names"), { status: 400 });
  if (a.toLowerCase() === b.toLowerCase()) {
    throw Object.assign(new Error("Players need different names"), { status: 400 });
  }

  await sql("delete from pass_matches where created_at < now() - interval '6 hours'");
  const open = await sql<{ count: string }>("select count(*)::text as count from pass_matches where status = 'open'");
  if (Number(open[0]?.count ?? 0) >= 150) {
    throw Object.assign(new Error("Too many games are open right now. Try again later."), { status: 429 });
  }

  const matchId = randomUUID();
  const token = randomBytes(18).toString("hex");
  const limit = guessLimit(ranked);
  await sql(
    `insert into pass_matches (id, token_hash, player_a, player_b, status, ranked, guesses_a, guesses_b, redemption, turn_seat, guess_locked_a, guess_locked_b)
     values ($1, $2, $3, $4, 'open', $5, $6, $6, false, 0, false, false)`,
    [matchId, hashToken(token), a, b, ranked, limit],
  );
  return { matchId, token, ranked, guessLimit: limit };
}

export async function pickPassSecret(matchId: string, token: string, seat: number, characterId: string): Promise<void> {
  if (seat !== 0 && seat !== 1) throw Object.assign(new Error("Unknown player"), { status: 400 });
  if (!CHARACTER_IDS.has(characterId)) throw Object.assign(new Error("Unknown character"), { status: 400 });
  const match = await loadMatch(matchId, token);
  if (match.status !== "open") throw Object.assign(new Error("This game is already finished"), { status: 400 });
  if (seat === 0) {
    await sql("update pass_matches set secret_a = $1 where id = $2 and status = 'open'", [characterId, matchId]);
  } else {
    await sql(
      `update pass_matches
       set secret_b = $1, turn_seat = 0, redemption = false, guess_locked_a = false, guess_locked_b = false
       where id = $2 and status = 'open'`,
      [characterId, matchId],
    );
  }
}

async function finishPass(match: PassRow, outcome: "a" | "b" | "tie"): Promise<void> {
  const updated = await sql<{ id: string }>(
    "update pass_matches set status = 'finished', redemption = false where id = $1 and status = 'open' returning id",
    [match.id],
  );
  if (!updated[0]) return;
  if (match.ranked === false) return;
  await recordMatch({
    gameId: match.id,
    mode: "pass",
    playerA: match.player_a,
    playerB: match.player_b,
    outcome,
  });
}

export async function markPassAsked(matchId: string, token: string, seat: number): Promise<void> {
  if (seat !== 0 && seat !== 1) throw Object.assign(new Error("Unknown player"), { status: 400 });
  const match = await loadMatch(matchId, token);
  if (match.status !== "open") throw Object.assign(new Error("This game is already finished"), { status: 400 });
  if (match.redemption) throw Object.assign(new Error("Redemption is a guess only"), { status: 400 });
  if (Number(match.turn_seat) !== seat) throw Object.assign(new Error("Wait for your turn to ask"), { status: 400 });
  if (seat === 0) {
    await sql("update pass_matches set guess_locked_a = true where id = $1 and status = 'open'", [matchId]);
  } else {
    await sql("update pass_matches set guess_locked_b = true where id = $1 and status = 'open'", [matchId]);
  }
}

export async function endPassTurn(matchId: string, token: string, seat: number): Promise<void> {
  if (seat !== 0 && seat !== 1) throw Object.assign(new Error("Unknown player"), { status: 400 });
  const match = await loadMatch(matchId, token);
  if (match.status !== "open") throw Object.assign(new Error("This game is already finished"), { status: 400 });
  if (match.redemption) throw Object.assign(new Error("Redemption is a guess only"), { status: 400 });
  if (Number(match.turn_seat) !== seat) throw Object.assign(new Error("Wait for your turn"), { status: 400 });
  const next = seat === 0 ? 1 : 0;
  if (next === 0) {
    await sql(
      "update pass_matches set turn_seat = 0, guess_locked_a = false where id = $1 and status = 'open'",
      [matchId],
    );
  } else {
    await sql(
      "update pass_matches set turn_seat = 1, guess_locked_b = false where id = $1 and status = 'open'",
      [matchId],
    );
  }
}

export async function guessPass(
  matchId: string,
  token: string,
  seat: number,
  characterId: string,
): Promise<PassGuessResult> {
  if (seat !== 0 && seat !== 1) throw Object.assign(new Error("Unknown player"), { status: 400 });
  if (!CHARACTER_IDS.has(characterId)) throw Object.assign(new Error("Unknown character"), { status: 400 });
  const match = await loadMatch(matchId, token);
  if (match.status !== "open") throw Object.assign(new Error("This game is already finished"), { status: 400 });
  const opponentSecret = seat === 0 ? match.secret_b : match.secret_a;
  if (!match.secret_a || !match.secret_b || !opponentSecret) {
    throw Object.assign(new Error("Both players need to lock a secret person"), { status: 400 });
  }
  if (Number(match.turn_seat) !== seat) throw Object.assign(new Error("Wait for your turn"), { status: 400 });
  const left = seat === 0 ? Number(match.guesses_a) : Number(match.guesses_b);
  const correct = opponentSecret === characterId;

  if (match.redemption) {
    if (seat !== 1) throw Object.assign(new Error("Only the second player gets the redemption guess"), { status: 400 });
    if (correct) {
      await finishPass(match, "tie");
      return { winner: "tie", correct: true, finished: true, guessesLeft: left, redemption: false };
    }
    await finishPass(match, "a");
    return { winner: 0, correct: false, finished: true, guessesLeft: left, redemption: false };
  }

  if (locked(match, seat)) {
    throw Object.assign(new Error("Asked a question this turn — wait for your next turn to guess"), { status: 400 });
  }
  if (left <= 0) throw Object.assign(new Error("No guesses left"), { status: 400 });

  if (correct) {
    if (seat === 0) {
      await sql(
        `update pass_matches
         set redemption = true, turn_seat = 1, guess_locked_b = false
         where id = $1 and status = 'open'`,
        [matchId],
      );
      return { winner: null, correct: true, finished: false, guessesLeft: left, redemption: true };
    }
    await finishPass(match, "b");
    return { winner: 1, correct: true, finished: true, guessesLeft: left, redemption: false };
  }

  const remaining = left - 1;
  const next = seat === 0 ? 1 : 0;
  if (seat === 0) {
    await sql(
      `update pass_matches
       set guesses_a = $1, turn_seat = $2, guess_locked_b = false
       where id = $3 and status = 'open'`,
      [remaining, remaining > 0 ? next : seat, matchId],
    );
  } else {
    await sql(
      `update pass_matches
       set guesses_b = $1, turn_seat = $2, guess_locked_a = false
       where id = $3 and status = 'open'`,
      [remaining, remaining > 0 ? next : seat, matchId],
    );
  }
  if (remaining > 0) return { winner: null, correct: false, finished: false, guessesLeft: remaining, redemption: false };
  const winner: 0 | 1 = seat === 0 ? 1 : 0;
  await finishPass(match, winner === 0 ? "a" : "b");
  return { winner, correct: false, finished: true, guessesLeft: 0, redemption: false };
}

export async function tiePass(matchId: string, token: string): Promise<void> {
  const match = await loadMatch(matchId, token);
  if (match.status !== "open") throw Object.assign(new Error("This game is already finished"), { status: 400 });
  if (match.redemption) throw Object.assign(new Error("Redemption is a guess only"), { status: 400 });
  if (!match.secret_a || !match.secret_b) {
    throw Object.assign(new Error("Both players need to lock a secret person"), { status: 400 });
  }
  await finishPass(match, "tie");
}
