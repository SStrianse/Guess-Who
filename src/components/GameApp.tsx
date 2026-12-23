"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Board, SecretPeek } from "@/components/Board";
import { CHARACTERS, ROSTER_NAMES, characterById, guessLimit } from "@/lib/characters";
import { apiUrl, pagePath, withBasePath } from "@/lib/paths";
import type { LeaderboardRow, OpenRoom, PublicRoom } from "@/lib/types";

type ChatMessage = {
  id: string;
  name: string;
  text: string;
  createdAt: number;
};

type Screen =
  | "home"
  | "create"
  | "join"
  | "online"
  | "pass-setup"
  | "pass-pick"
  | "pass-handoff"
  | "pass-play"
  | "free";

type PassState = {
  names: [string, string];
  secrets: [string | null, string | null];
  boards: [string[], string[]];
  history: [string[][], string[][]];
  turn: 0 | 1;
  picking: 0 | 1;
  winner: 0 | 1 | "tie" | null;
  recorded: boolean;
  ranked: boolean;
  guessLimit: number;
  guessesLeft: [number, number];
  guessNote: string;
  guessLocked: [boolean, boolean];
  redemption: boolean;
  matchId: string;
  matchToken: string;
};

const SUGGESTED = [
  "Do they wear glasses?",
  "Do they have a hat?",
  "Are they smiling?",
  "Do they Smell?",
];

function sessionKey(code: string) {
  return `guesswho:${code}`;
}

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(apiUrl(url), init);
  const data = (await res.json()) as T & { error?: string };
  if (!res.ok) throw new Error(data.error || "Request failed");
  return data;
}

export function GameApp() {
  const [screen, setScreen] = useState<Screen>("home");
  const [name, setName] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [openRooms, setOpenRooms] = useState<OpenRoom[]>([]);
  const [joinWait, setJoinWait] = useState<{
    lobbyId: string;
    requestId: string;
    requestToken: string;
    hostName: string;
  } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [boardOpen, setBoardOpen] = useState(false);
  const [leaders, setLeaders] = useState<LeaderboardRow[]>([]);
  const [archive, setArchive] = useState<LeaderboardRow[]>([]);
  const [boardTab, setBoardTab] = useState<"live" | "archive">("live");
  const [sortKey, setSortKey] = useState<"wins" | "winPct" | "gamesPlayed">("wins");

  const [token, setToken] = useState("");
  const [room, setRoom] = useState<PublicRoom | null>(null);
  const [question, setQuestion] = useState("");
  const [guessOpen, setGuessOpen] = useState(false);
  const [guessId, setGuessId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [peek, setPeek] = useState(false);

  const [pass, setPass] = useState<PassState | null>(null);
  const [passNames, setPassNames] = useState<[string, string]>(["", ""]);
  const [ranked, setRanked] = useState(true);
  const [freeSecret, setFreeSecret] = useState<string | null>(null);
  const [freeBoard, setFreeBoard] = useState<string[]>([]);
  const [freeHistory, setFreeHistory] = useState<string[][]>([]);
  const [freePeek, setFreePeek] = useState(false);
  const [chatText, setChatText] = useState("");
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatError, setChatError] = useState("");
  const chatLogRef = useRef<HTMLDivElement | null>(null);
  const [onlinePlayers, setOnlinePlayers] = useState<string[]>([]);
  const presenceIdRef = useRef("");

  const loadLeaders = useCallback(async () => {
    const data = await api<{ live: LeaderboardRow[]; archive: LeaderboardRow[] }>("/api/leaderboard");
    setLeaders(data.live);
    setArchive(data.archive);
  }, []);

  const loadChat = useCallback(async () => {
    const data = await api<{ messages: ChatMessage[] }>("/api/chat");
    setChatMessages(data.messages);
  }, []);

  useEffect(() => {
    const saved = localStorage.getItem("guesswho:player-name") || localStorage.getItem("guesswho:chat-name");
    if (saved) setName(saved);
    const existing = localStorage.getItem("guesswho:presence-id");
    const id = existing && /^[A-Za-z0-9_-]{8,64}$/.test(existing) ? existing : crypto.randomUUID();
    localStorage.setItem("guesswho:presence-id", id);
    presenceIdRef.current = id;
  }, []);

  useEffect(() => {
    const onlineName = (room?.you.name || name).trim();
    const beat = () => {
      const id = presenceIdRef.current;
      if (!id) return;
      const request = onlineName
        ? api<{ players: { name: string }[] }>("/api/presence", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ id, name: onlineName }),
          })
        : api<{ players: { name: string }[] }>("/api/presence");
      request.then((data) => setOnlinePlayers(data.players.map((player) => player.name))).catch(() => undefined);
    };
    beat();
    const timer = window.setInterval(beat, 4000);
    return () => window.clearInterval(timer);
  }, [room?.you.name, name]);

  useEffect(() => {
    if (screen !== "home" && screen !== "create" && screen !== "join") return;
    loadChat().catch(() => undefined);
    const id = window.setInterval(() => {
      loadChat().catch(() => undefined);
    }, 1500);
    return () => window.clearInterval(id);
  }, [screen, loadChat]);

  useEffect(() => {
    const log = chatLogRef.current;
    if (!log) return;
    log.scrollTop = log.scrollHeight;
  }, [chatMessages.length, screen]);

  useEffect(() => {
    loadLeaders().catch(() => undefined);
    const params = new URLSearchParams(window.location.search);
    const code = params.get("room")?.toUpperCase();
    if (code && /^[A-Z]{4}$/.test(code)) {
      setJoinCode(code);
      const saved = sessionStorage.getItem(sessionKey(code));
      if (saved) {
        const parsed = JSON.parse(saved) as { token: string };
        setToken(parsed.token);
        setScreen("online");
        api<{ room: PublicRoom }>(`/api/rooms/${code}`, {
          headers: { "x-player-token": parsed.token },
        })
          .then((data) => setRoom(data.room))
          .catch(() => {
            sessionStorage.removeItem(sessionKey(code));
            setScreen("join");
          });
      } else {
        setScreen("join");
      }
    }
  }, [loadLeaders]);

  useEffect(() => {
    if (screen !== "join" || joinWait) return;
    const loadRooms = () => {
      api<{ rooms: OpenRoom[] }>("/api/rooms/lobby")
        .then((data) => setOpenRooms(data.rooms))
        .catch(() => undefined);
    };
    loadRooms();
    const id = window.setInterval(loadRooms, 1500);
    return () => window.clearInterval(id);
  }, [screen, joinWait]);

  useEffect(() => {
    if (!joinWait) return;
    const id = window.setInterval(() => {
      api<
        | { status: "pending"; hostName: string }
        | { status: "declined" }
        | { status: "accepted"; token: string; room: PublicRoom }
      >(`/api/rooms/lobby?lobbyId=${encodeURIComponent(joinWait.lobbyId)}&requestId=${encodeURIComponent(joinWait.requestId)}`, {
        headers: { "x-player-token": joinWait.requestToken },
      })
        .then((data) => {
          if (data.status === "pending") return;
          if (data.status === "declined") {
            setJoinWait(null);
            setError("The host declined that join request.");
            return;
          }
          sessionStorage.setItem(sessionKey(data.room.code), JSON.stringify({ token: data.token }));
          setToken(data.token);
          setRoom(data.room);
          setJoinWait(null);
          setScreen("online");
          window.history.replaceState(null, "", pagePath(`room=${data.room.code}`));
        })
        .catch((err) => {
          setJoinWait(null);
          setError(err instanceof Error ? err.message : "That join request ended.");
        });
    }, 800);
    return () => window.clearInterval(id);
  }, [joinWait]);

  useEffect(() => {
    if (screen !== "online" || !room?.code || !token) return;
    const id = window.setInterval(() => {
      api<{ room: PublicRoom }>(`/api/rooms/${room.code}`, {
        headers: { "x-player-token": token },
      })
        .then((data) => setRoom(data.room))
        .catch(() => undefined);
    }, 800);
    return () => window.clearInterval(id);
  }, [screen, room?.code, token]);

  useEffect(() => {
    if (room?.status === "finished") loadLeaders().catch(() => undefined);
  }, [room?.status, loadLeaders]);

  useEffect(() => {
    if (!boardOpen) return;
    loadLeaders().catch(() => undefined);
    const id = window.setInterval(() => {
      loadLeaders().catch(() => undefined);
    }, 1000);
    return () => window.clearInterval(id);
  }, [boardOpen, loadLeaders]);

  const sortedLeaders = useMemo(() => {
    const source = boardTab === "live" ? leaders : archive;
    return [...source].sort((a, b) => {
      if (sortKey === "winPct") return b.winPct - a.winPct || b.wins - a.wins;
      if (sortKey === "gamesPlayed") return b.gamesPlayed - a.gamesPlayed || b.wins - a.wins;
      return b.wins - a.wins || b.winPct - a.winPct;
    });
  }, [leaders, archive, boardTab, sortKey]);

  async function createRoom() {
    setBusy(true);
    setError("");
    try {
      const data = await api<{ token: string; room: PublicRoom }>("/api/rooms", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name, ranked }),
      });
      sessionStorage.setItem(sessionKey(data.room.code), JSON.stringify({ token: data.token }));
      setToken(data.token);
      setRoom(data.room);
      setScreen("online");
      window.history.replaceState(null, "", pagePath(`room=${data.room.code}`));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create room");
    } finally {
      setBusy(false);
    }
  }

  async function requestJoin(lobbyId: string) {
    setBusy(true);
    setError("");
    try {
      const data = await api<{ requestId: string; requestToken: string; hostName: string }>("/api/rooms/lobby", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ lobbyId, name }),
      });
      setJoinWait({
        lobbyId,
        requestId: data.requestId,
        requestToken: data.requestToken,
        hostName: data.hostName,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not request that room");
    } finally {
      setBusy(false);
    }
  }

  async function cancelJoin() {
    if (!joinWait) return;
    const waiting = joinWait;
    setJoinWait(null);
    await api("/api/rooms/lobby", {
      method: "POST",
      headers: { "content-type": "application/json", "x-player-token": waiting.requestToken },
      body: JSON.stringify({ cancel: true, lobbyId: waiting.lobbyId, requestId: waiting.requestId }),
    }).catch(() => undefined);
  }

  async function joinRoom() {
    setBusy(true);
    setError("");
    try {
      const data = await api<{ token: string; room: PublicRoom }>("/api/rooms", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name, code: joinCode, join: true }),
      });
      sessionStorage.setItem(sessionKey(data.room.code), JSON.stringify({ token: data.token }));
      setToken(data.token);
      setRoom(data.room);
      setScreen("online");
      window.history.replaceState(null, "", pagePath(`room=${data.room.code}`));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not join room");
    } finally {
      setBusy(false);
    }
  }

  async function act(action: string, payload: Record<string, unknown> = {}) {
    if (!room || !token) return false;
    setError("");
    try {
      const data = await api<{ room: PublicRoom }>(`/api/rooms/${room.code}`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-player-token": token },
        body: JSON.stringify({ action, payload }),
      });
      setRoom(data.room);
      if (action === "guess" || action === "acceptTie") await loadLeaders();
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action failed");
      return false;
    }
  }

  function chooseName(value: string) {
    setName(value);
    const cleaned = value.replace(/\s+/g, " ").trim().slice(0, 24);
    if (cleaned) localStorage.setItem("guesswho:player-name", cleaned);
    else localStorage.removeItem("guesswho:player-name");
  }

  async function sendChat() {
    const sender = name.trim();
    setChatError("");
    try {
      await api("/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: sender, text: chatText }),
      });
      localStorage.setItem("guesswho:player-name", sender);
      setChatText("");
      await loadChat();
    } catch (err) {
      setChatError(err instanceof Error ? err.message : "Could not send that message");
    }
  }

  function goHome() {
    if (joinWait) void cancelJoin();
    setScreen("home");
    setRoom(null);
    setToken("");
    setError("");
    setGuessOpen(false);
    window.history.replaceState(null, "", pagePath());
  }

  async function copyLink() {
    if (!room) return;
    const url = `${window.location.origin}${pagePath(`room=${room.code}`)}`;
    await navigator.clipboard.writeText(url);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  }

  function startFree() {
    const pick = CHARACTERS[Math.floor(Math.random() * CHARACTERS.length)];
    setFreeSecret(pick.id);
    setFreeBoard([]);
    setFreeHistory([]);
    setFreePeek(false);
    setScreen("free");
  }

  function flipLocal(
    board: string[],
    history: string[][],
    id: string,
  ): { board: string[]; history: string[][] } {
    const nextHistory = [...history, board].slice(-40);
    const next = board.includes(id) ? board.filter((x) => x !== id) : [...board, id];
    return { board: next, history: nextHistory };
  }

  async function startPassMatch(names: [string, string], matchRanked: boolean) {
    const data = await api<{ matchId: string; token: string; ranked: boolean; guessLimit: number }>("/api/pass", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "start", playerA: names[0], playerB: names[1], ranked: matchRanked }),
    });
    return data;
  }

  async function finishPassGuess(characterId: string) {
    if (!pass) return;
    setError("");
    try {
      const data = await api<{
        winner: 0 | 1 | "tie" | null;
        correct: boolean;
        finished: boolean;
        guessesLeft: number;
        redemption: boolean;
      }>("/api/pass", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: "guess",
          matchId: pass.matchId,
          token: pass.matchToken,
          seat: pass.turn,
          characterId,
        }),
      });
      const guessesLeft: [number, number] = [...pass.guessesLeft];
      guessesLeft[pass.turn] = data.guessesLeft;
      const guessedName = characterById(characterId)?.name ?? "that person";
      setGuessId(null);
      setGuessOpen(false);
      if (data.redemption) {
        setPeek(false);
        setPass({
          ...pass,
          guessesLeft,
          redemption: true,
          guessLocked: [pass.guessLocked[0], false],
          guessNote: `${pass.names[0]} guessed correctly! ${pass.names[1]} gets 1 redemption guess to tie.`,
          turn: 1,
        });
        setScreen("pass-handoff");
        return;
      }
      if (!data.finished) {
        const left = data.guessesLeft;
        const nextTurn = pass.turn === 0 ? 1 : 0;
        const guessLocked: [boolean, boolean] = [...pass.guessLocked];
        guessLocked[nextTurn] = false;
        setPeek(false);
        setPass({
          ...pass,
          guessesLeft,
          guessLocked,
          redemption: false,
          guessNote: `Not ${guessedName}! ${left} guess${left === 1 ? "" : "es"} left`,
          turn: nextTurn,
        });
        setScreen("pass-handoff");
        return;
      }
      setPass({ ...pass, guessesLeft, guessNote: "", redemption: false, winner: data.winner, recorded: true });
      await loadLeaders();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the guess");
    }
  }

  async function finishPassTie() {
    if (!pass) return;
    setError("");
    try {
      await api("/api/pass", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "tie", matchId: pass.matchId, token: pass.matchToken }),
      });
      setPass({ ...pass, winner: "tie", recorded: true });
      await loadLeaders();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the tie");
    }
  }

  const pendingQuestion = room?.qa.find((q) => q.answer == null && q.fromId !== room.you.id);

  return (
    <div className="app-shell">
      <header className="topbar">
        <button className="brand" onClick={goHome} style={{ background: "none", border: 0, padding: 0 }}>
          <img src={withBasePath("/guess-who-logo.webp")} alt="Guess WHO?" />
          <small><span className="studio-badge">SenStudio</span> · Credit to Vishy for the idea</small>
        </button>
        <div className="top-actions">
          <button className="btn ghost" onClick={() => setRulesOpen(true)}>House Rules</button>
          <button className="btn ghost" onClick={() => { setBoardTab("live"); setBoardOpen(true); loadLeaders().catch(() => undefined); }}>Leaderboard</button>
        </div>
      </header>

      <div className="app-body">
      <div className="app-main">

      {screen === "home" && (
        <section className="hero">
          <h1>Class board is open.</h1>
          <p className="lede">
            Thirty faces, one secret person, and a live leaderboard that updates as soon as a game finishes.
            Play online, pass one laptop, or flip cards solo while you talk it out.
          </p>
          <div className="panel stack lobby-name">
            <h2>Your name</h2>
            <p className="muted">Pick your name so everyone in the lobby can see who you are.</p>
            <NamePicker name={name} setName={chooseName} />
          </div>
          <div className="mode-grid">
            <button className="mode-card red" onClick={() => { setError(""); setScreen("create"); }}>
              <strong>Create room</strong>
              Get a 4-letter code and a link your opponent can open.
            </button>
            <button className="mode-card blue" onClick={() => { setError(""); setScreen("join"); }}>
              <strong>Join room</strong>
              See open rooms and request to join, or enter a code you were given.
            </button>
            <button className="mode-card gold" onClick={() => { setError(""); setScreen("pass-setup"); }}>
              <strong>Pass & Play</strong>
              One phone or laptop, with a privacy screen between turns.
            </button>
            <button className="mode-card green" onClick={startFree}>
              <strong>Freeboard</strong>
              Jump in solo, get a random person, and flip cards while you play out loud.
            </button>
          </div>
          <LobbyChat
            name={name}
            text={chatText}
            setText={setChatText}
            messages={chatMessages}
            error={chatError}
            logRef={chatLogRef}
            onSend={sendChat}
          />
        </section>
      )}

      {(screen === "create" || screen === "join") && (
        <section className="panel stack">
          <h2>{screen === "create" ? "Create a room" : "Join a room"}</h2>
          <NamePicker name={name} setName={chooseName} />
          {screen === "create" ? <RankPicker ranked={ranked} setRanked={setRanked} /> : (
            <p className="muted">Open rooms are listed here. The host has to accept your request before you sit down.</p>
          )}
          {screen === "join" && joinWait ? (
            <div className="info-banner">
              Waiting for {joinWait.hostName} to accept your request.
              <div className="row">
                <button className="btn secondary" onClick={() => void cancelJoin()}>Cancel request</button>
              </div>
            </div>
          ) : null}
          {screen === "join" && !joinWait ? (
            <div className="room-list">
              <h3>Open rooms</h3>
              {openRooms.length === 0 ? <p className="muted">No rooms are waiting right now.</p> : null}
              {openRooms.map((openRoom) => (
                <div className="room-row" key={openRoom.lobbyId}>
                  <div>
                    <strong>{openRoom.hostName}</strong>
                    <div className="muted">Waiting for an opponent</div>
                  </div>
                  <RankBadge ranked={openRoom.ranked} />
                  <button className="btn" disabled={busy || !name.trim()} onClick={() => void requestJoin(openRoom.lobbyId)}>
                    Request
                  </button>
                </div>
              ))}
            </div>
          ) : null}
          {screen === "join" && !joinWait ? (
            <div className="stack">
              <input
                className="field"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase().slice(0, 4))}
                placeholder="Room code"
                autoCapitalize="characters"
              />
              <p className="muted">Have a code or link? Enter the code to join that room directly.</p>
            </div>
          ) : null}
          {error ? <div className="error">{error}</div> : null}
          <div className="row">
            {screen === "create" ? (
              <button className="btn" disabled={busy || !name.trim()} onClick={createRoom}>Open the room</button>
            ) : (
              <button className="btn" disabled={busy || !name.trim() || joinCode.trim().length !== 4 || Boolean(joinWait)} onClick={joinRoom}>
                Join with code
              </button>
            )}
            <button className="btn secondary" onClick={goHome}>Back</button>
          </div>
          <LobbyChat
            name={name}
            text={chatText}
            setText={setChatText}
            messages={chatMessages}
            error={chatError}
            logRef={chatLogRef}
            onSend={sendChat}
          />
        </section>
      )}

      {screen === "online" && !room && (
        <section className="panel"><h2>Opening room…</h2></section>
      )}

      {screen === "online" && room && (
        <OnlineGame
          room={room}
          error={error}
          question={question}
          setQuestion={setQuestion}
          peek={peek}
          setPeek={setPeek}
          copied={copied}
          pendingQuestion={pendingQuestion}
          guessOpen={guessOpen}
          guessId={guessId}
          setGuessOpen={setGuessOpen}
          setGuessId={setGuessId}
          act={act}
          copyLink={copyLink}
          goHome={goHome}
        />
      )}

      {screen === "pass-setup" && (
        <section className="panel stack">
          <h2>Pass & Play</h2>
          <p className="muted">Two players, one device. After each turn, hand it over without peeking.</p>
          <label>Player 1</label>
          <NamePicker name={passNames[0]} setName={(value) => setPassNames([value, passNames[1]])} />
          <label>Player 2</label>
          <NamePicker name={passNames[1]} setName={(value) => setPassNames([passNames[0], value])} />
          <RankPicker ranked={ranked} setRanked={setRanked} />
          <div className="row">
            <button
              className="btn"
              disabled={!passNames[0].trim() || !passNames[1].trim()}
              onClick={async () => {
                const names: [string, string] = [passNames[0].trim(), passNames[1].trim()];
                setBusy(true);
                setError("");
                try {
                  const started = await startPassMatch(names, ranked);
                  setPass({
                    names,
                    secrets: [null, null],
                    boards: [[], []],
                    history: [[], []],
                    turn: 0,
                    picking: 0,
                    winner: null,
                    recorded: false,
                    ranked: started.ranked,
                    guessLimit: started.guessLimit,
                    guessesLeft: [started.guessLimit, started.guessLimit],
                    guessNote: "",
                    guessLocked: [false, false],
                    redemption: false,
                    matchId: started.matchId,
                    matchToken: started.token,
                  });
                  setScreen("pass-pick");
                } catch (err) {
                  setError(err instanceof Error ? err.message : "Could not start the game");
                } finally {
                  setBusy(false);
                }
              }}
            >
              Start
            </button>
            <button className="btn secondary" onClick={goHome}>Back</button>
          </div>
          {error ? <div className="error">{error}</div> : null}
        </section>
      )}

      {screen === "pass-pick" && pass && (
        <section className="stack">
          <div className="panel stack">
            <div className="row" style={{ justifyContent: "space-between" }}>
              <h2>{pass.names[pass.picking]}, pick your secret person</h2>
              <RankBadge ranked={pass.ranked} />
            </div>
            <p className="muted">Only you should be looking at the screen.</p>
          </div>
          <Board
            title="Choose your person"
            eliminated={[]}
            selectable
            selectedId={pass.secrets[pass.picking]}
            onSelect={(id) => {
              const secrets: [string | null, string | null] = [...pass.secrets];
              secrets[pass.picking] = id;
              setPass({ ...pass, secrets });
            }}
          />
          <div className="row">
            <button
              className="btn secondary"
              onClick={() => {
                const pick = CHARACTERS[Math.floor(Math.random() * CHARACTERS.length)].id;
                const secrets: [string | null, string | null] = [...pass.secrets];
                secrets[pass.picking] = pick;
                setPass({ ...pass, secrets });
              }}
            >
              Random
            </button>
            <button
              className="btn"
              disabled={!pass.secrets[pass.picking]}
              onClick={async () => {
                const secret = pass.secrets[pass.picking];
                if (!secret) return;
                setError("");
                try {
                  await api("/api/pass", {
                    method: "POST",
                    headers: { "content-type": "application/json" },
                    body: JSON.stringify({
                      action: "pick",
                      matchId: pass.matchId,
                      token: pass.matchToken,
                      seat: pass.picking,
                      characterId: secret,
                    }),
                  });
                  if (pass.picking === 0) {
                    setPass({ ...pass, picking: 1 });
                    setScreen("pass-handoff");
                  } else {
                    setPass({ ...pass, turn: 0 });
                    setScreen("pass-handoff");
                  }
                } catch (err) {
                  setError(err instanceof Error ? err.message : "Could not lock that person");
                }
              }}
            >
              Lock it in
            </button>
          </div>
        </section>
      )}

      {screen === "pass-handoff" && pass && (
        <div className="handoff">
          <div className="panel stack">
            <RankBadge ranked={pass.ranked} />
            <h2>Pass the device</h2>
            {pass.guessNote ? <div className="warn-banner">{pass.guessNote}</div> : null}
            <p>
              Hand it to <strong>{pass.picking === 1 && !pass.secrets[1] ? pass.names[1] : pass.names[pass.turn]}</strong>.
              No peeking.
            </p>
            <button
              className="btn"
              onClick={() => {
                if (pass.picking === 1 && pass.secrets[0] && !pass.secrets[1]) setScreen("pass-pick");
                else setScreen("pass-play");
              }}
            >
              I&apos;m {pass.picking === 1 && !pass.secrets[1] ? pass.names[1] : pass.names[pass.turn]}
            </button>
          </div>
        </div>
      )}

      {screen === "pass-play" && pass && (
        <section className="stack">
          {error ? <div className="error">{error}</div> : null}
          {pass.winner != null ? (
            <div className="panel stack">
              <div className="row" style={{ justifyContent: "space-between" }}>
                <h2>
                  {pass.winner === "tie"
                    ? "It is a tie."
                    : `${pass.names[pass.winner]} wins!`}
                </h2>
                <RankBadge ranked={pass.ranked} />
              </div>
              {!pass.ranked ? <p className="muted">Unranked — not recorded on leaderboard</p> : null}
              <RevealPair
                leftName={pass.names[0]}
                leftId={pass.secrets[0]}
                rightName={pass.names[1]}
                rightId={pass.secrets[1]}
              />
              <div className="row">
                <button
                  className="btn"
                  onClick={async () => {
                    setError("");
                    try {
                      const started = await startPassMatch(pass.names, pass.ranked);
                      setPass({
                        ...pass,
                        secrets: [null, null],
                        boards: [[], []],
                        history: [[], []],
                        turn: 0,
                        picking: 0,
                        winner: null,
                        recorded: false,
                        ranked: started.ranked,
                        guessLimit: started.guessLimit,
                        guessesLeft: [started.guessLimit, started.guessLimit],
                        guessNote: "",
                        guessLocked: [false, false],
                        redemption: false,
                        matchId: started.matchId,
                        matchToken: started.token,
                      });
                      setScreen("pass-pick");
                    } catch (err) {
                      setError(err instanceof Error ? err.message : "Could not start a rematch");
                    }
                  }}
                >
                  Rematch
                </button>
                <button className="btn secondary" onClick={goHome}>Home</button>
              </div>
            </div>
          ) : (
            <>
              <div className="guess-hud">
                <RankBadge ranked={pass.ranked} />
                <span>Guesses left: {pass.guessesLeft[pass.turn]}/{pass.guessLimit}</span>
                <span>{pass.names[pass.turn === 0 ? 1 : 0]}: {pass.guessesLeft[pass.turn === 0 ? 1 : 0]}/{pass.guessLimit}</span>
                <button
                  className="btn danger"
                  disabled={pass.guessLocked[pass.turn] && !pass.redemption}
                  title={pass.guessLocked[pass.turn] && !pass.redemption ? "Asked a question this turn — wait for your next turn to guess" : undefined}
                  onClick={() => setGuessOpen(true)}
                >
                  Guess
                </button>
              </div>
              {pass.redemption ? (
                <div className="info-banner">
                  {pass.names[0]} guessed correctly. {pass.names[1]} gets 1 redemption guess to tie the game.
                </div>
              ) : null}
              {pass.guessLocked[pass.turn] && !pass.redemption ? (
                <div className="warn-banner">Asked a question this turn — wait for your next turn to guess</div>
              ) : null}
              {pass.guessNote ? <div className="warn-banner">{pass.guessNote}</div> : null}
              <SecretPeek secretId={pass.secrets[pass.turn]} hidden={!peek} />
              <div className="row">
                <PeekButton onPeek={setPeek} />
                <button
                  className="btn secondary"
                  onClick={() => {
                    const turn = pass.turn;
                    const boards: [string[], string[]] = [[...pass.boards[0]], [...pass.boards[1]]];
                    const history: [string[][], string[][]] = [[...pass.history[0]], [...pass.history[1]]];
                    history[turn] = [...history[turn], boards[turn]].slice(-40);
                    boards[turn] = [];
                    setPass({ ...pass, boards, history });
                  }}
                >
                  Reset board
                </button>
                <button
                  className="btn secondary"
                  disabled={pass.history[pass.turn].length === 0}
                  onClick={() => {
                    const turn = pass.turn;
                    const history: [string[][], string[][]] = [[...pass.history[0]], [...pass.history[1]]];
                    const prev = history[turn].pop();
                    if (!prev) return;
                    const boards: [string[], string[]] = [[...pass.boards[0]], [...pass.boards[1]]];
                    boards[turn] = prev;
                    setPass({ ...pass, boards, history });
                  }}
                >
                  Undo
                </button>
              </div>
              <Board
                title={`${pass.names[pass.turn]}'s board`}
                subtitle="Flip anyone who cannot be your opponent."
                eliminated={pass.boards[pass.turn]}
                tone={pass.turn === 0 ? "red" : "blue"}
                onFlip={(id) => {
                  const turn = pass.turn;
                  const flipped = flipLocal(pass.boards[turn], pass.history[turn], id);
                  const boards: [string[], string[]] = [[...pass.boards[0]], [...pass.boards[1]]];
                  const history: [string[][], string[][]] = [[...pass.history[0]], [...pass.history[1]]];
                  boards[turn] = flipped.board;
                  history[turn] = flipped.history;
                  setPass({ ...pass, boards, history });
                }}
              />
              <div className="row">
                <button
                  className="btn secondary"
                  disabled={pass.redemption || pass.guessLocked[pass.turn]}
                  onClick={async () => {
                    setError("");
                    try {
                      await api("/api/pass", {
                        method: "POST",
                        headers: { "content-type": "application/json" },
                        body: JSON.stringify({
                          action: "asked",
                          matchId: pass.matchId,
                          token: pass.matchToken,
                          seat: pass.turn,
                        }),
                      });
                      const guessLocked: [boolean, boolean] = [...pass.guessLocked];
                      guessLocked[pass.turn] = true;
                      setGuessOpen(false);
                      setPass({ ...pass, guessLocked, guessNote: "" });
                    } catch (err) {
                      setError(err instanceof Error ? err.message : "Could not record the question");
                    }
                  }}
                >
                  Asked a question
                </button>
                <button className="btn secondary" disabled={pass.redemption} onClick={() => finishPassTie()}>Call it a tie</button>
                <button
                  className="btn"
                  disabled={pass.redemption}
                  onClick={async () => {
                    setError("");
                    try {
                      await api("/api/pass", {
                        method: "POST",
                        headers: { "content-type": "application/json" },
                        body: JSON.stringify({
                          action: "endTurn",
                          matchId: pass.matchId,
                          token: pass.matchToken,
                          seat: pass.turn,
                        }),
                      });
                      const nextTurn = pass.turn === 0 ? 1 : 0;
                      const guessLocked: [boolean, boolean] = [...pass.guessLocked];
                      guessLocked[nextTurn] = false;
                      setPeek(false);
                      setGuessOpen(false);
                      setPass({ ...pass, turn: nextTurn, guessLocked, guessNote: "" });
                      setScreen("pass-handoff");
                    } catch (err) {
                      setError(err instanceof Error ? err.message : "Could not end the turn");
                    }
                  }}
                >
                  End turn
                </button>
              </div>
              {guessOpen && (
                <GuessModal
                  ranked={pass.ranked}
                  guessId={guessId}
                  error={error}
                  setGuessId={setGuessId}
                  onClose={() => setGuessOpen(false)}
                  onConfirm={async () => {
                    if (!guessId) return;
                    await finishPassGuess(guessId);
                  }}
                />
              )}
            </>
          )}
        </section>
      )}

      {screen === "free" && (
        <section className="stack">
          <SecretPeek secretId={freeSecret} hidden={!freePeek} />
          <div className="row">
            <PeekButton onPeek={setFreePeek} />
            <button className="btn secondary" onClick={startFree}>New random person</button>
            <button
              className="btn secondary"
              onClick={() => {
                setFreeHistory((h) => [...h, freeBoard].slice(-40));
                setFreeBoard([]);
              }}
            >
              Reset
            </button>
            <button
              className="btn secondary"
              disabled={freeHistory.length === 0}
              onClick={() => {
                const prev = freeHistory[freeHistory.length - 1];
                setFreeHistory((h) => h.slice(0, -1));
                if (prev) setFreeBoard(prev);
              }}
            >
              Undo
            </button>
            <button className="btn" onClick={goHome}>Home</button>
          </div>
          <Board
            title="Freeboard"
            subtitle="Flip cards while you play in person or over voice."
            eliminated={freeBoard}
            onFlip={(id) => {
              const flipped = flipLocal(freeBoard, freeHistory, id);
              setFreeBoard(flipped.board);
              setFreeHistory(flipped.history);
            }}
          />
        </section>
      )}

      </div>
      <aside className="online-sidebar">
        <h2>Online</h2>
        <p className="muted">{onlinePlayers.length === 0 ? "Nobody is online yet." : `${onlinePlayers.length} here now`}</p>
        <ul>
          {onlinePlayers.map((player, index) => (
            <li key={`${player}-${index}`}>{player}</li>
          ))}
        </ul>
      </aside>
      </div>

      <footer className="footer">
        SenStudio · Credit to Vishy for the idea · If you mess up the board or forget to reset it, you will get eviscerated.
      </footer>

      {rulesOpen && (
        <div className="modal-backdrop" onClick={() => setRulesOpen(false)}>
          <div className="modal-card stack" onClick={(e) => e.stopPropagation()}>
            <h2>House Rules</h2>
            <p><strong>SenStudio · Credit to Vishy for the idea.</strong></p>
            <p>Best Question: Do they Smell? Answer: Yes they do (the person has Evan)</p>
            <p>EVAN YOU SMELLLLLLLLL</p>
            <p>IF YOU GAME GETS MESSED UP IT DOESN&apos;T COUNT AS A WIN TIE OR LOSS</p>
            <p><span style={{ color: "#d7263d", fontWeight: 900 }}>Red</span> = Banned for not resetting slide 1 day</p>
            <p><span style={{ color: "#e08900", fontWeight: 900 }}>Orange</span> = Banned for cheating and harassing 2 day</p>
            <p><strong>IF YOU MESS UP A SLIDE OR DONT RESET IT AFTER YOUR GAME YOU WILL GET EVISCERATED</strong></p>
            <p>Owen also answers to King O on the later boards. hendy stays lowercase, because that is how the nameplate was written.</p>
            <button className="btn" onClick={() => setRulesOpen(false)}>Got it</button>
          </div>
        </div>
      )}

      {boardOpen && (
        <div className="modal-backdrop" onClick={() => setBoardOpen(false)}>
          <div className="modal-card stack" onClick={(e) => e.stopPropagation()}>
            <h2>{boardTab === "live" ? "Live Leaderboard" : "Original Slides Archive"}</h2>
            <div className="row">
              <button className={`chip ${boardTab === "live" ? "active" : ""}`} onClick={() => setBoardTab("live")}>Live Leaderboard</button>
              <button className={`chip ${boardTab === "archive" ? "active" : ""}`} onClick={() => setBoardTab("archive")}>Original Slides Archive</button>
            </div>
            <p className="muted">
              {boardTab === "live"
                ? "Starts fresh. Ranked online and Pass & Play games update this board as soon as they finish. Unranked games do not."
                : "The class records from the original slides. These numbers stay as they were."}
            </p>
            <div className="row">
              <button className={`chip ${sortKey === "wins" ? "active" : ""}`} onClick={() => setSortKey("wins")}>Wins</button>
              <button className={`chip ${sortKey === "winPct" ? "active" : ""}`} onClick={() => setSortKey("winPct")}>Win %</button>
              <button className={`chip ${sortKey === "gamesPlayed" ? "active" : ""}`} onClick={() => setSortKey("gamesPlayed")}>Games Played</button>
            </div>
            <p className="muted scroll-hint">Swipe the table sideways to see Games and Win %.</p>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Player</th>
                    <th><button className="sort-btn" onClick={() => setSortKey("wins")}>Wins</button></th>
                    <th>Losses</th>
                    <th>Ties</th>
                    <th><button className="sort-btn" onClick={() => setSortKey("gamesPlayed")}>Games</button></th>
                    <th><button className="sort-btn" onClick={() => setSortKey("winPct")}>Win %</button></th>
                  </tr>
                </thead>
                <tbody>
                  {sortedLeaders.length === 0 ? (
                    <tr>
                      <td colSpan={6}>No games finished yet. Win one and it shows up here.</td>
                    </tr>
                  ) : sortedLeaders.map((row) => (
                    <tr key={row.id}>
                      <td>{row.name}</td>
                      <td>{row.wins}</td>
                      <td>{row.losses}</td>
                      <td>{row.ties}</td>
                      <td>{row.gamesPlayed}</td>
                      <td>{Math.round(row.winPct * 100)}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <button className="btn" onClick={() => setBoardOpen(false)}>Close</button>
          </div>
        </div>
      )}
    </div>
  );
}

function PeekButton({ onPeek }: { onPeek: (value: boolean) => void }) {
  return (
    <button
      className="btn secondary"
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        onPeek(true);
      }}
      onPointerUp={() => onPeek(false)}
      onPointerCancel={() => onPeek(false)}
    >
      Hold to peek
    </button>
  );
}

function RevealPair({
  leftName,
  leftId,
  rightName,
  rightId,
}: {
  leftName: string;
  leftId: string | null | undefined;
  rightName: string;
  rightId: string | null | undefined;
}) {
  const left = characterById(leftId);
  const right = characterById(rightId);
  return (
    <div className="reveal-row">
      <div className="reveal-card">
        {left ? <img src={left.image} alt={left.name} /> : null}
        <span>{leftName}: {left?.name ?? "nobody"}</span>
      </div>
      <div className="reveal-card">
        {right ? <img src={right.image} alt={right.name} /> : null}
        <span>{rightName}: {right?.name ?? "nobody"}</span>
      </div>
    </div>
  );
}

function GuessModal({
  ranked,
  guessId,
  error,
  setGuessId,
  onClose,
  onConfirm,
}: {
  ranked: boolean;
  guessId: string | null;
  error: string;
  setGuessId: (value: string | null) => void;
  onClose: () => void;
  onConfirm: () => void | Promise<void>;
}) {
  const limit = guessLimit(ranked);
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card guess-modal stack" onClick={(e) => e.stopPropagation()}>
        <h2>Guess their person</h2>
        <p className="muted">
          Ask or guess on your turn, not both. {ranked ? "Ranked" : "Unranked"} games allow {limit} guesses. A wrong guess uses one up and ends the turn. If the first player guesses correctly, the second player gets one redemption guess to tie.
        </p>
        {error ? <div className="error">{error}</div> : null}
        <div className="guess-grid">
          {CHARACTERS.map((character) => (
            <button
              key={character.id}
              type="button"
              className={`guess-card ${guessId === character.id ? "active" : ""}`}
              onClick={() => setGuessId(character.id)}
            >
              <img src={character.image} alt="" />
              <span>{character.name}</span>
            </button>
          ))}
        </div>
        <div className="guess-actions">
          <button className="btn danger" disabled={!guessId} onClick={() => void onConfirm()}>
            Final Guess
          </button>
          <button className="btn secondary" onClick={onClose}>Cancel</button>
        </div>
      </div>
    </div>
  );
}

function LobbyChat({
  name,
  text,
  setText,
  messages,
  error,
  logRef,
  onSend,
}: {
  name: string;
  text: string;
  setText: (value: string) => void;
  messages: ChatMessage[];
  error: string;
  logRef: { current: HTMLDivElement | null };
  onSend: () => void | Promise<void>;
}) {
  return (
    <div className="lobby-chat">
      <h2>Lobby chat</h2>
      <p className="muted">{name.trim() ? `Everyone in the lobby can see this chat. You are ${name.trim()}.` : "Pick your name above to chat and show up as online."}</p>
      <div className="chat-log" ref={logRef}>
        {messages.length === 0 ? <div className="muted">No messages yet. Say hi.</div> : null}
        {messages.map((message) => (
          <div className="chat-line" key={message.id}>
            <div className="who">{message.name}</div>
            <div>{message.text}</div>
          </div>
        ))}
      </div>
      {error ? <div className="error">{error}</div> : null}
      <form
        className="chat-compose"
        onSubmit={(event) => {
          event.preventDefault();
          void onSend();
        }}
      >
        <input
          className="field"
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder="Message the lobby"
          maxLength={200}
          aria-label="Chat message"
        />
        <button className="btn" type="submit" disabled={!name.trim() || !text.trim()}>Send</button>
      </form>
    </div>
  );
}

function RankBadge({ ranked }: { ranked: boolean }) {
  return <span className={`rank-badge ${ranked ? "ranked" : "unranked"}`}>{ranked ? "Ranked" : "Unranked"}</span>;
}

function RankPicker({ ranked, setRanked }: { ranked: boolean; setRanked: (value: boolean) => void }) {
  return (
    <div className="stack">
      <div className="muted">Does this game count on the Live Leaderboard?</div>
      <div className="row">
        <button type="button" className={`chip ${ranked ? "active" : ""}`} onClick={() => setRanked(true)}>Ranked</button>
        <button type="button" className={`chip ${ranked ? "" : "active"}`} onClick={() => setRanked(false)}>Unranked</button>
      </div>
      <p className="muted">
        {ranked
          ? "Ranked games update the Live Leaderboard when they finish."
          : "Unranked games are not recorded on the leaderboard."}
      </p>
    </div>
  );
}

function NamePicker({ name, setName }: { name: string; setName: (value: string) => void }) {
  return (
    <div className="stack">
      <input className="field" value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" maxLength={24} />
      <div className="name-picks">
        {ROSTER_NAMES.map((rosterName) => (
          <button key={rosterName} className={`chip ${name === rosterName ? "active" : ""}`} onClick={() => setName(rosterName)}>
            {rosterName}
          </button>
        ))}
      </div>
    </div>
  );
}

function OnlineGame({
  room,
  error,
  question,
  setQuestion,
  peek,
  setPeek,
  copied,
  pendingQuestion,
  guessOpen,
  guessId,
  setGuessOpen,
  setGuessId,
  act,
  copyLink,
  goHome,
}: {
  room: PublicRoom;
  error: string;
  question: string;
  setQuestion: (value: string) => void;
  peek: boolean;
  setPeek: (value: boolean) => void;
  copied: boolean;
  pendingQuestion: PublicRoom["qa"][number] | undefined;
  guessOpen: boolean;
  guessId: string | null;
  setGuessOpen: (value: boolean) => void;
  setGuessId: (value: string | null) => void;
  act: (action: string, payload?: Record<string, unknown>) => Promise<boolean>;
  copyLink: () => Promise<void>;
  goHome: () => void;
}) {
  const picking = room.status === "lobby";
  const yourTurn = room.turnPlayerId === room.you.id;

  return (
    <section className="stack">
      <div className="panel stack">
        <div className="row" style={{ justifyContent: "space-between" }}>
          <div>
            <div className="row">
              <h2>Room {room.code}</h2>
              <RankBadge ranked={room.ranked} />
            </div>
            <div className="muted">
              {room.you.name}
              {room.opponent ? ` vs ${room.opponent.name}` : " · waiting for an opponent"}
            </div>
          </div>
          <div className="row">
            <button className="btn secondary" onClick={copyLink}>{copied ? "Copied" : "Copy link"}</button>
            <button className="btn secondary" onClick={goHome}>Leave</button>
          </div>
        </div>
        {error ? <div className="error">{error}</div> : null}
        {!room.opponent && <div className="info-banner">Share the code {room.code} or the copied link. Players in the join lobby can also request to join.</div>}
        {!room.opponent && room.joinRequests.length > 0 && (
          <div className="stack">
            <h3>Join requests</h3>
            {room.joinRequests.map((request) => (
              <div className="room-row" key={request.id}>
                <strong>{request.name}</strong>
                <button className="btn" onClick={() => act("acceptJoin", { requestId: request.id })}>Accept</button>
                <button className="btn secondary" onClick={() => act("declineJoin", { requestId: request.id })}>Decline</button>
              </div>
            ))}
          </div>
        )}
        {room.status === "playing" && room.redemption && (
          <div className="info-banner">
            {room.you.goesFirst ? "You" : room.opponent?.name ?? "Player 1"} guessed correctly.{" "}
            {room.you.goesFirst ? `${room.opponent?.name ?? "Player 2"} gets` : "You get"} 1 redemption guess to tie the game.
          </div>
        )}
        {room.status === "playing" && !room.redemption && (
          <div className="turn-banner">{yourTurn ? "Your turn — ask or guess, not both." : `${room.opponent?.name ?? "Opponent"} is up. You can still flip cards.`}</div>
        )}
      </div>

      {picking && (
        <>
          <div className="panel stack">
            <h2>Pick your secret person</h2>
            <SecretPeek secretId={room.you.secretId} />
            <div className="row">
              <button className="btn secondary" onClick={() => act("randomPick")}>Random</button>
              <button className="btn" disabled={!room.you.secretId || !room.opponent || room.you.ready} onClick={() => act("ready")}>
                {room.you.ready ? "Waiting for opponent" : "Ready"}
              </button>
            </div>
            {room.opponent && (
              <p className="muted">
                {room.opponent.name}: {room.opponent.hasSecret ? "picked a person" : "still choosing"}
                {room.opponent.ready ? " · ready" : ""}
              </p>
            )}
          </div>
          <Board
            title="Secret person"
            eliminated={[]}
            selectable
            selectedId={room.you.secretId}
            onSelect={(id) => act("pick", { characterId: id })}
          />
        </>
      )}

      {room.status === "playing" && (
        <div className="play-layout">
          <div className="stack">
            <SecretPeek secretId={room.you.secretId} hidden={!peek} />
            <div className="guess-hud">
              <PeekButton onPeek={setPeek} />
              <button className="btn secondary" onClick={() => act("undo")} disabled={!room.you.canUndo}>Undo</button>
              <button className="btn secondary" onClick={() => act("reset")}>Reset board</button>
              <button className="btn secondary" disabled={!yourTurn || room.redemption} onClick={() => act("endTurn")}>End turn</button>
              <span>Guesses left: {room.you.guessesLeft}/{room.you.guessLimit}</span>
              {room.opponent ? <span>{room.opponent.name}: {room.opponent.guessesLeft}/{room.you.guessLimit}</span> : null}
              <button
                className="btn danger"
                disabled={room.redemption ? room.you.goesFirst : !yourTurn || room.you.guessLocked}
                title={
                  room.you.guessLocked && !room.redemption
                    ? "Asked a question this turn — wait for your next turn to guess"
                    : undefined
                }
                onClick={() => setGuessOpen(true)}
              >
                {room.redemption && !room.you.goesFirst ? "Redemption guess" : "Guess"}
              </button>
            </div>
            {room.you.guessLocked && !room.redemption ? (
              <div className="warn-banner">Asked a question this turn — wait for your next turn to guess</div>
            ) : null}
            {room.lastGuess && !room.lastGuess.correct ? (
              <div className="warn-banner">
                Not {characterById(room.lastGuess.characterId)?.name}!{" "}
                {room.lastGuess.byId === room.you.id
                  ? `${room.you.guessesLeft} guess${room.you.guessesLeft === 1 ? "" : "es"} left`
                  : `${room.opponent?.name ?? "Opponent"} has ${room.opponent?.guessesLeft ?? 0} left`}
              </div>
            ) : null}
            <Board
              title={`${room.you.name}'s board`}
              subtitle="Tap a card to flip it down or back up."
              eliminated={room.you.eliminated}
              onFlip={(id) => act("flip", { characterId: id })}
            />
          </div>
          <aside className="panel stack">
            <h2>Q&A</h2>
            <p className="muted">Optional if you are already talking out loud.</p>
            {pendingQuestion && (
              <div className="warn-banner">
                {pendingQuestion.fromName} asks: {pendingQuestion.text}
                <div className="row" style={{ marginTop: 8 }}>
                  <button className="btn" onClick={() => act("answer", { qaId: pendingQuestion.id, value: "yes" })}>Yes</button>
                  <button className="btn danger" onClick={() => act("answer", { qaId: pendingQuestion.id, value: "no" })}>No</button>
                </div>
              </div>
            )}
            <input className="field" value={question} disabled={!yourTurn || room.redemption} onChange={(e) => setQuestion(e.target.value)} placeholder="Ask a yes/no question" maxLength={140} />
            <div className="name-picks">
              {SUGGESTED.map((text) => (
                <button key={text} className="chip" onClick={() => setQuestion(text)}>{text}</button>
              ))}
            </div>
            <button
              className="btn blue"
              disabled={!yourTurn || room.redemption}
              onClick={async () => {
                await act("ask", { text: question });
                setQuestion("");
              }}
            >
              Ask
            </button>
            {room.tieProposedBy && room.tieProposedBy !== room.you.id ? (
              <div className="warn-banner">
                Opponent offered a tie.
                <div className="row" style={{ marginTop: 8 }}>
                  <button className="btn" onClick={() => act("acceptTie")}>Accept tie</button>
                  <button className="btn secondary" onClick={() => act("declineTie")}>Keep playing</button>
                </div>
              </div>
            ) : (
              <button className="btn secondary" disabled={room.redemption} onClick={() => act("proposeTie")}>Offer a tie</button>
            )}
            <div className="qa-log">
              {room.qa.length === 0 ? <div className="muted">No questions yet.</div> : null}
              {[...room.qa].reverse().map((entry) => (
                <div className="qa-item" key={entry.id}>
                  <div className="who">{entry.fromName}</div>
                  <div>{entry.text}</div>
                  <div className="muted">{entry.answer ? entry.answer.toUpperCase() : "Waiting…"}</div>
                </div>
              ))}
            </div>
          </aside>
        </div>
      )}

      {room.status === "finished" && (
        <div className="panel stack">
          <div className="row" style={{ justifyContent: "space-between" }}>
            <h2>
              {room.outcome === "tie"
                ? "Tie game."
                : room.winnerId === room.you.id
                  ? "You win!"
                  : `${room.opponent?.name ?? "Opponent"} wins.`}
            </h2>
            <RankBadge ranked={room.ranked} />
          </div>
          {!room.ranked ? <p className="muted">Unranked — not recorded on leaderboard</p> : null}
          <RevealPair
            leftName="You"
            leftId={room.reveal?.you}
            rightName={room.opponent?.name ?? "Opponent"}
            rightId={room.reveal?.opponent}
          />
          {room.lastGuess && (
            <p className="muted">
              Last guess: {characterById(room.lastGuess.characterId)?.name} — {room.lastGuess.correct ? "correct" : "wrong"}.
            </p>
          )}
          <button className="btn" onClick={() => act("rematch")}>
            {room.rematchVotes.includes(room.you.id) ? "Waiting for rematch" : "Rematch"}
          </button>
        </div>
      )}

      {guessOpen && (
        <GuessModal
          ranked={room.ranked}
          guessId={guessId}
          error={error}
          setGuessId={setGuessId}
          onClose={() => setGuessOpen(false)}
          onConfirm={async () => {
            if (!guessId) return;
            const ok = await act("guess", { characterId: guessId });
            if (!ok) return;
            setGuessOpen(false);
            setGuessId(null);
          }}
        />
      )}
    </section>
  );
}
