import { randomBytes, randomUUID } from "node:crypto";
import { CHARACTER_IDS, CHARACTERS, characterById, cleanName, guessLimit } from "./characters";
import { sql } from "./db";
import { recordMatch } from "./leaderboard";
import type { JoinRequest, OpenRoom, PlayerRecord, PublicRoom, RoomState } from "./types";

const HOST_FRESH_MS = 25000;
const REQUEST_TTL_MS = 3 * 60 * 1000;

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ";
type RoomRow = { code: string; state: RoomState; version: number };

function newCode(): string {
  const bytes = randomBytes(4);
  let code = "";
  for (let i = 0; i < 4; i++) code += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  return code;
}

function newGameId(): string {
  return randomUUID();
}

function emptyPlayer(name: string): PlayerRecord {
  return {
    id: randomUUID(),
    token: randomBytes(18).toString("hex"),
    name: cleanName(name),
    secretId: null,
    eliminated: [],
    history: [],
    ready: false,
    lastSeen: Date.now(),
    guessesLeft: 0,
    guessLocked: false,
  };
}

function freshBoard(player: PlayerRecord): PlayerRecord {
  return {
    ...player,
    secretId: null,
    eliminated: [],
    history: [],
    ready: false,
    lastSeen: Date.now(),
    guessesLeft: 0,
    guessLocked: false,
  };
}

function firstPlayerId(state: RoomState): string | null {
  return state.firstPlayerId ?? state.players[0]?.id ?? null;
}

function beginTurn(state: RoomState, playerId: string) {
  state.turnPlayerId = playerId;
  const player = state.players.find((p) => p.id === playerId);
  if (player) player.guessLocked = false;
}

export function publicRoom(state: RoomState, you: PlayerRecord, version: number): PublicRoom {
  const opponent = state.players.find((p) => p.id !== you.id) ?? null;
  const finished = state.status === "finished";
  const limit = guessLimit(state.ranked !== false);
  return {
    code: state.code,
    status: state.status,
    ranked: state.ranked !== false,
    version,
    you: {
      id: you.id,
      name: you.name,
      secretId: you.secretId,
      eliminated: you.eliminated,
      ready: you.ready,
      canUndo: you.history.length > 0,
      guessesLeft: you.guessesLeft ?? limit,
      guessLimit: limit,
      guessLocked: Boolean(you.guessLocked),
      goesFirst: firstPlayerId(state) === you.id,
    },
    opponent: opponent
      ? {
          id: opponent.id,
          name: opponent.name,
          ready: opponent.ready,
          hasSecret: Boolean(opponent.secretId),
          eliminatedCount: opponent.eliminated.length,
          connected: Date.now() - opponent.lastSeen < 20000,
          guessesLeft: opponent.guessesLeft ?? limit,
        }
      : null,
    qa: state.qa,
    turnPlayerId: state.turnPlayerId,
    firstPlayerId: firstPlayerId(state),
    redemption: Boolean(state.redemption),
    outcome: state.outcome,
    winnerId: state.winnerId,
    lastGuess: state.lastGuess,
    tieProposedBy: state.tieProposedBy,
    rematchVotes: state.rematchVotes,
    reveal: finished
      ? {
          you: you.secretId,
          opponent: opponent?.secretId ?? null,
        }
      : null,
    joinRequests:
      state.players[0]?.id === you.id && state.players.length === 1
        ? pendingRequests(state).map((request) => ({ id: request.id, name: request.name }))
        : [],
  };
}

function requestsOf(state: RoomState): JoinRequest[] {
  state.joinRequests ??= [];
  return state.joinRequests;
}

function pendingRequests(state: RoomState): JoinRequest[] {
  const cutoff = Date.now() - REQUEST_TTL_MS;
  return requestsOf(state).filter((request) => request.status === "pending" && request.createdAt >= cutoff);
}

function declineOpenRequests(state: RoomState, exceptId?: string) {
  for (const request of requestsOf(state)) {
    if (request.id === exceptId) continue;
    if (request.status === "pending" || (request.status === "accepted" && !request.playerToken)) {
      request.status = "declined";
    }
  }
}

function roomIsOpen(state: RoomState): boolean {
  const host = state.players[0];
  const claimed = (state.joinRequests ?? []).some((request) => request.status === "accepted" && !request.playerToken);
  return (
    state.status === "lobby" &&
    state.players.length === 1 &&
    Boolean(host) &&
    !claimed &&
    Date.now() - host.lastSeen < HOST_FRESH_MS
  );
}

async function loadRoom(code: string): Promise<RoomRow | null> {
  const rows = await sql<RoomRow>("select code, state, version from rooms where code = $1", [code]);
  const row = rows[0];
  if (!row) return null;
  const state = typeof row.state === "string" ? (JSON.parse(row.state) as RoomState) : row.state;
  return { code: row.code, state, version: Number(row.version) };
}

async function saveRoom(code: string, state: RoomState, version: number): Promise<number | null> {
  const rows = await sql<{ version: number }>(
    `update rooms
     set state = $1::jsonb, version = version + 1, updated_at = now()
     where code = $2 and version = $3
     returning version`,
    [JSON.stringify(state), code, version],
  );
  return rows[0] ? Number(rows[0].version) : null;
}

async function mutateRoom(
  code: string,
  token: string,
  mutator: (state: RoomState, you: PlayerRecord) => void | Promise<void>,
): Promise<{ state: RoomState; you: PlayerRecord; version: number }> {
  for (let attempt = 0; attempt < 6; attempt++) {
    const room = await loadRoom(code);
    if (!room) throw Object.assign(new Error("Room not found"), { status: 404 });
    const you = room.state.players.find((p) => p.token === token);
    if (!you) throw Object.assign(new Error("Not in this room"), { status: 403 });
    you.lastSeen = Date.now();
    await mutator(room.state, you);
    const version = await saveRoom(code, room.state, room.version);
    if (version != null) {
      const savedYou = room.state.players.find((p) => p.token === token)!;
      return { state: room.state, you: savedYou, version };
    }
  }
  throw Object.assign(new Error("Room is busy, try again"), { status: 409 });
}

export async function createRoom(name: string, ranked = true): Promise<{ token: string; room: PublicRoom }> {
  const cleaned = cleanName(name);
  if (!cleaned) throw Object.assign(new Error("Pick a name"), { status: 400 });

  await sql("delete from rooms where updated_at < now() - interval '12 hours'");
  const openRooms = await sql<{ count: string }>("select count(*)::text as count from rooms");
  if (Number(openRooms[0]?.count ?? 0) >= 150) {
    throw Object.assign(new Error("Too many rooms are open right now. Try again later."), { status: 429 });
  }

  for (let i = 0; i < 12; i++) {
    const code = newCode();
    const host = emptyPlayer(cleaned);
    const state: RoomState = {
      code,
      status: "lobby",
      gameId: newGameId(),
      ranked,
      players: [host],
      lobbyId: randomUUID(),
      joinRequests: [],
      qa: [],
      turnPlayerId: null,
      firstPlayerId: null,
      redemption: false,
      winnerId: null,
      outcome: null,
      lastGuess: null,
      tieProposedBy: null,
      rematchVotes: [],
      leaderboardApplied: false,
      createdAt: Date.now(),
    };
    try {
      await sql("insert into rooms (code, state, version) values ($1, $2::jsonb, 1)", [
        code,
        JSON.stringify(state),
      ]);
      return { token: host.token, room: publicRoom(state, host, 1) };
    } catch {
      // code collision, try again
    }
  }
  throw Object.assign(new Error("Could not create a room"), { status: 500 });
}

export async function joinRoom(
  codeRaw: string,
  name: string,
): Promise<{ token: string; room: PublicRoom }> {
  const code = codeRaw.trim().toUpperCase();
  const cleaned = cleanName(name);
  if (!/^[A-Z]{4}$/.test(code)) throw Object.assign(new Error("Enter a 4-letter room code"), { status: 400 });
  if (!cleaned) throw Object.assign(new Error("Pick a name"), { status: 400 });

  for (let attempt = 0; attempt < 6; attempt++) {
    const room = await loadRoom(code);
    if (!room) throw Object.assign(new Error("Room not found"), { status: 404 });
    if (room.state.players.length >= 2) {
      throw Object.assign(new Error("That room is full"), { status: 409 });
    }
    const guest = emptyPlayer(cleaned);
    room.state.players.push(guest);
    declineOpenRequests(room.state);
    const version = await saveRoom(code, room.state, room.version);
    if (version != null) return { token: guest.token, room: publicRoom(room.state, guest, version) };
  }
  throw Object.assign(new Error("Room is busy, try again"), { status: 409 });
}

async function loadRooms(): Promise<RoomRow[]> {
  const rows = await sql<RoomRow>("select code, state, version from rooms");
  return rows.map((row) => ({
    code: row.code,
    version: Number(row.version),
    state: typeof row.state === "string" ? (JSON.parse(row.state) as RoomState) : row.state,
  }));
}

async function findRoomByLobbyId(lobbyId: string): Promise<RoomRow | null> {
  const rooms = await loadRooms();
  return rooms.find((room) => room.state.lobbyId === lobbyId) ?? null;
}

export async function listOpenRooms(): Promise<OpenRoom[]> {
  const rooms = await loadRooms();
  const open: OpenRoom[] = [];
  for (const room of rooms) {
    if (!roomIsOpen(room.state)) continue;
    if (!room.state.lobbyId) {
      room.state.lobbyId = randomUUID();
      const version = await saveRoom(room.code, room.state, room.version);
      if (version == null) continue;
    }
    open.push({
      lobbyId: room.state.lobbyId,
      hostName: room.state.players[0].name,
      ranked: room.state.ranked !== false,
    });
  }
  return open.sort((a, b) => a.hostName.localeCompare(b.hostName));
}

export async function requestJoin(
  lobbyId: string,
  name: string,
): Promise<{ requestId: string; requestToken: string; hostName: string }> {
  const cleaned = cleanName(name);
  if (!lobbyId.trim()) throw Object.assign(new Error("Pick a room"), { status: 400 });
  if (!cleaned) throw Object.assign(new Error("Pick a name"), { status: 400 });

  for (let attempt = 0; attempt < 6; attempt++) {
    const room = await findRoomByLobbyId(lobbyId.trim());
    if (!room || !roomIsOpen(room.state)) {
      throw Object.assign(new Error("That room is no longer open"), { status: 409 });
    }
    const pending = pendingRequests(room.state);
    if (pending.length >= 8) {
      throw Object.assign(new Error("That room already has several join requests"), { status: 429 });
    }
    const request: JoinRequest = {
      id: randomUUID(),
      token: randomBytes(18).toString("hex"),
      name: cleaned,
      status: "pending",
      createdAt: Date.now(),
    };
    requestsOf(room.state).push(request);
    const version = await saveRoom(room.code, room.state, room.version);
    if (version != null) {
      return { requestId: request.id, requestToken: request.token, hostName: room.state.players[0].name };
    }
  }
  throw Object.assign(new Error("Room is busy, try again"), { status: 409 });
}

export async function readJoinRequest(
  lobbyId: string,
  requestId: string,
  requestToken: string,
): Promise<
  | { status: "pending"; hostName: string }
  | { status: "declined" }
  | { status: "accepted"; token: string; room: PublicRoom }
> {
  if (!lobbyId.trim() || !requestId.trim() || !requestToken.trim()) {
    throw Object.assign(new Error("Join request not found"), { status: 404 });
  }

  for (let attempt = 0; attempt < 6; attempt++) {
    const room = await findRoomByLobbyId(lobbyId.trim());
    if (!room) throw Object.assign(new Error("That room is no longer open"), { status: 404 });
    const request = requestsOf(room.state).find((entry) => entry.id === requestId && entry.token === requestToken);
    if (!request) throw Object.assign(new Error("Join request not found"), { status: 404 });

    if (request.status === "declined" || (request.status === "pending" && Date.now() - request.createdAt >= REQUEST_TTL_MS)) {
      if (request.status === "pending") {
        request.status = "declined";
        const version = await saveRoom(room.code, room.state, room.version);
        if (version == null) continue;
      }
      return { status: "declined" };
    }

    if (request.status === "pending") {
      return { status: "pending", hostName: room.state.players[0]?.name ?? "the host" };
    }

    if (request.playerToken) {
      const seated = room.state.players.find((player) => player.token === request.playerToken);
      if (!seated) return { status: "declined" };
      return { status: "accepted", token: seated.token, room: publicRoom(room.state, seated, room.version) };
    }

    if (room.state.players.length >= 2 || room.state.status !== "lobby") {
      request.status = "declined";
      const version = await saveRoom(room.code, room.state, room.version);
      if (version == null) continue;
      return { status: "declined" };
    }

    const guest = emptyPlayer(request.name);
    room.state.players.push(guest);
    request.playerToken = guest.token;
    declineOpenRequests(room.state, request.id);
    const version = await saveRoom(room.code, room.state, room.version);
    if (version != null) {
      return { status: "accepted", token: guest.token, room: publicRoom(room.state, guest, version) };
    }
  }
  throw Object.assign(new Error("Room is busy, try again"), { status: 409 });
}

export async function cancelJoinRequest(lobbyId: string, requestId: string, requestToken: string): Promise<void> {
  for (let attempt = 0; attempt < 6; attempt++) {
    const room = await findRoomByLobbyId(lobbyId.trim());
    if (!room) return;
    const request = requestsOf(room.state).find((entry) => entry.id === requestId && entry.token === requestToken);
    if (!request || request.playerToken) return;
    request.status = "declined";
    const version = await saveRoom(room.code, room.state, room.version);
    if (version != null) return;
  }
}

export async function getRoom(codeRaw: string, token: string): Promise<PublicRoom> {
  const code = codeRaw.trim().toUpperCase();
  const room = await loadRoom(code);
  if (!room) throw Object.assign(new Error("Room not found"), { status: 404 });
  const you = room.state.players.find((p) => p.token === token);
  if (!you) throw Object.assign(new Error("Not in this room"), { status: 403 });
  return publicRoom(room.state, you, room.version);
}

function pushHistory(player: PlayerRecord) {
  player.history.push([...player.eliminated]);
  if (player.history.length > 40) player.history.shift();
}

function maybeStart(state: RoomState) {
  if (
    state.players.length === 2 &&
    state.players.every((p) => p.secretId && p.ready) &&
    state.status === "lobby"
  ) {
    state.status = "playing";
    state.firstPlayerId = state.players[0].id;
    state.redemption = false;
    beginTurn(state, state.players[0].id);
    state.qa = [];
    state.winnerId = null;
    state.outcome = null;
    state.lastGuess = null;
    state.tieProposedBy = null;
    state.rematchVotes = [];
    const limit = guessLimit(state.ranked !== false);
    for (const player of state.players) {
      player.guessesLeft = limit;
      player.guessLocked = false;
    }
  }
}

async function finishIfNeeded(state: RoomState) {
  if (state.status !== "finished" || state.leaderboardApplied) return;
  if (state.players.length < 2) return;
  if (state.ranked === false) {
    state.leaderboardApplied = true;
    return;
  }
  const [a, b] = state.players;
  let outcome: "a" | "b" | "tie" = "tie";
  if (state.outcome === "win" && state.winnerId === a.id) outcome = "a";
  else if (state.outcome === "win" && state.winnerId === b.id) outcome = "b";
  await recordMatch({
    gameId: state.gameId,
    roomCode: state.code,
    mode: "online",
    playerA: a.name,
    playerB: b.name,
    outcome,
  });
  state.leaderboardApplied = true;
}

export async function act(
  codeRaw: string,
  token: string,
  action: string,
  payload: Record<string, unknown>,
): Promise<PublicRoom> {
  const code = codeRaw.trim().toUpperCase();
  const result = await mutateRoom(code, token, async (state, you) => {
    const opponent = state.players.find((p) => p.id !== you.id);

    if (action === "acceptJoin" || action === "declineJoin") {
      if (state.players[0]?.id !== you.id) {
        throw Object.assign(new Error("Only the host can answer join requests"), { status: 403 });
      }
      if (state.players.length !== 1 || state.status !== "lobby") {
        throw Object.assign(new Error("That room is no longer open"), { status: 409 });
      }
      const requestId = String(payload.requestId ?? "");
      const request = pendingRequests(state).find((entry) => entry.id === requestId);
      if (!request) throw Object.assign(new Error("Join request not found"), { status: 404 });
      if (action === "declineJoin") {
        request.status = "declined";
        return;
      }
      request.status = "accepted";
      declineOpenRequests(state, request.id);
      return;
    }

    if (action === "pick") {
      if (state.status === "finished") throw Object.assign(new Error("Start a rematch first"), { status: 400 });
      const characterId = String(payload.characterId ?? "");
      if (!CHARACTER_IDS.has(characterId)) throw Object.assign(new Error("Unknown character"), { status: 400 });
      you.secretId = characterId;
      you.ready = false;
      return;
    }

    if (action === "randomPick") {
      if (state.status === "finished") throw Object.assign(new Error("Start a rematch first"), { status: 400 });
      const pick = CHARACTERS[Math.floor(Math.random() * CHARACTERS.length)];
      you.secretId = pick.id;
      you.ready = false;
      return;
    }

    if (action === "ready") {
      if (!you.secretId) throw Object.assign(new Error("Pick your secret person first"), { status: 400 });
      if (!opponent) throw Object.assign(new Error("Waiting for an opponent"), { status: 400 });
      you.ready = true;
      maybeStart(state);
      return;
    }

    if (action === "flip") {
      if (state.status !== "playing") throw Object.assign(new Error("Game is not in play"), { status: 400 });
      const characterId = String(payload.characterId ?? "");
      if (!CHARACTER_IDS.has(characterId)) throw Object.assign(new Error("Unknown character"), { status: 400 });
      pushHistory(you);
      if (you.eliminated.includes(characterId)) {
        you.eliminated = you.eliminated.filter((id) => id !== characterId);
      } else {
        you.eliminated = [...you.eliminated, characterId];
      }
      return;
    }

    if (action === "reset") {
      if (state.status !== "playing") throw Object.assign(new Error("Game is not in play"), { status: 400 });
      pushHistory(you);
      you.eliminated = [];
      return;
    }

    if (action === "undo") {
      if (state.status !== "playing") throw Object.assign(new Error("Game is not in play"), { status: 400 });
      const prev = you.history.pop();
      if (prev) you.eliminated = prev;
      return;
    }

    if (action === "ask") {
      if (state.status !== "playing") throw Object.assign(new Error("Game is not in play"), { status: 400 });
      if (state.redemption) throw Object.assign(new Error("Redemption is a guess only"), { status: 400 });
      if (state.turnPlayerId !== you.id) throw Object.assign(new Error("Wait for your turn to ask"), { status: 400 });
      const text = String(payload.text ?? "").replace(/\s+/g, " ").trim().slice(0, 140);
      if (!text) throw Object.assign(new Error("Type a question"), { status: 400 });
      if (state.qa.length >= 80) throw Object.assign(new Error("Question log is full"), { status: 400 });
      state.qa.push({
        id: randomUUID(),
        fromId: you.id,
        fromName: you.name,
        text,
        answer: null,
        createdAt: Date.now(),
      });
      you.guessLocked = true;
      return;
    }

    if (action === "answer") {
      if (state.status !== "playing") throw Object.assign(new Error("Game is not in play"), { status: 400 });
      if (state.redemption) throw Object.assign(new Error("Redemption is a guess only"), { status: 400 });
      const qaId = String(payload.qaId ?? "");
      const value = payload.value === "yes" || payload.value === "no" ? payload.value : null;
      if (!value) throw Object.assign(new Error("Answer yes or no"), { status: 400 });
      const entry = state.qa.find((q) => q.id === qaId);
      if (!entry) throw Object.assign(new Error("Question not found"), { status: 404 });
      if (entry.fromId === you.id) throw Object.assign(new Error("Wait for your opponent to answer"), { status: 400 });
      entry.answer = value;
      beginTurn(state, you.id);
      return;
    }

    if (action === "endTurn") {
      if (state.status !== "playing" || !opponent) return;
      if (state.redemption) throw Object.assign(new Error("Redemption is a guess only"), { status: 400 });
      if (state.turnPlayerId !== you.id) throw Object.assign(new Error("Wait for your turn"), { status: 400 });
      beginTurn(state, opponent.id);
      return;
    }

    if (action === "guess") {
      if (state.status !== "playing") throw Object.assign(new Error("Game is not in play"), { status: 400 });
      if (!opponent?.secretId) throw Object.assign(new Error("Opponent has not picked"), { status: 400 });
      const characterId = String(payload.characterId ?? "");
      if (!CHARACTER_IDS.has(characterId)) throw Object.assign(new Error("Unknown character"), { status: 400 });
      const guessed = characterById(characterId)?.name ?? "that person";
      const correct = opponent.secretId === characterId;
      state.lastGuess = { byId: you.id, characterId, correct };
      state.tieProposedBy = null;

      if (state.redemption) {
        const secondId = state.players.find((p) => p.id !== firstPlayerId(state))?.id;
        if (you.id !== secondId) {
          throw Object.assign(new Error("Only the second player gets the redemption guess"), { status: 400 });
        }
        state.redemption = false;
        state.status = "finished";
        if (correct) {
          state.outcome = "tie";
          state.winnerId = null;
        } else {
          state.outcome = "win";
          state.winnerId = firstPlayerId(state);
        }
        await finishIfNeeded(state);
        return;
      }

      if (state.turnPlayerId !== you.id) {
        throw Object.assign(new Error("Wait for your turn to guess"), { status: 400 });
      }
      if (you.guessLocked) {
        throw Object.assign(new Error("Asked a question this turn — wait for your next turn to guess"), { status: 400 });
      }
      const limit = guessLimit(state.ranked !== false);
      const left = you.guessesLeft ?? limit;
      if (left <= 0) throw Object.assign(new Error("No guesses left"), { status: 400 });
      if (correct) {
        if (you.id === firstPlayerId(state) && opponent) {
          state.redemption = true;
          beginTurn(state, opponent.id);
          state.qa.push({
            id: randomUUID(),
            fromId: you.id,
            fromName: you.name,
            text: `Guessed ${guessed} — correct. ${opponent.name} gets 1 redemption guess to tie.`,
            answer: "yes",
            createdAt: Date.now(),
          });
          return;
        }
        state.status = "finished";
        state.outcome = "win";
        state.winnerId = you.id;
        await finishIfNeeded(state);
        return;
      }
      you.guessesLeft = left - 1;
      if (you.guessesLeft > 0) {
        if (opponent) beginTurn(state, opponent.id);
        const remaining = you.guessesLeft;
        state.qa.push({
          id: randomUUID(),
          fromId: you.id,
          fromName: you.name,
          text: `Guessed ${guessed} — wrong. ${remaining} guess${remaining === 1 ? "" : "es"} left.`,
          answer: "no",
          createdAt: Date.now(),
        });
        return;
      }
      state.status = "finished";
      state.outcome = "win";
      state.winnerId = opponent.id;
      await finishIfNeeded(state);
      return;
    }

    if (action === "proposeTie") {
      if (state.status !== "playing") throw Object.assign(new Error("Game is not in play"), { status: 400 });
      if (state.redemption) throw Object.assign(new Error("Redemption is a guess only"), { status: 400 });
      state.tieProposedBy = you.id;
      return;
    }

    if (action === "acceptTie") {
      if (state.status !== "playing") throw Object.assign(new Error("Game is not in play"), { status: 400 });
      if (state.redemption) throw Object.assign(new Error("Redemption is a guess only"), { status: 400 });
      if (!state.tieProposedBy || state.tieProposedBy === you.id) {
        throw Object.assign(new Error("No tie offer to accept"), { status: 400 });
      }
      state.status = "finished";
      state.outcome = "tie";
      state.winnerId = null;
      state.tieProposedBy = null;
      await finishIfNeeded(state);
      return;
    }

    if (action === "declineTie") {
      state.tieProposedBy = null;
      return;
    }

    if (action === "rematch") {
      if (state.status !== "finished") throw Object.assign(new Error("Finish this game first"), { status: 400 });
      if (!state.rematchVotes.includes(you.id)) state.rematchVotes.push(you.id);
      if (state.players.length === 2 && state.players.every((p) => state.rematchVotes.includes(p.id))) {
        state.gameId = newGameId();
        state.status = "lobby";
        state.players = state.players.map(freshBoard);
        state.qa = [];
        state.turnPlayerId = null;
        state.firstPlayerId = null;
        state.redemption = false;
        state.winnerId = null;
        state.outcome = null;
        state.lastGuess = null;
        state.tieProposedBy = null;
        state.rematchVotes = [];
        state.leaderboardApplied = false;
      }
      return;
    }

    throw Object.assign(new Error("Unknown action"), { status: 400 });
  });

  return publicRoom(result.state, result.you, result.version);
}
