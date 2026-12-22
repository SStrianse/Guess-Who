export type RoomStatus = "lobby" | "playing" | "finished";

export type JoinRequestStatus = "pending" | "accepted" | "declined";

export type JoinRequest = {
  id: string;
  token: string;
  name: string;
  status: JoinRequestStatus;
  createdAt: number;
  playerToken?: string;
};

export type QaEntry = {
  id: string;
  fromId: string;
  fromName: string;
  text: string;
  answer: "yes" | "no" | null;
  createdAt: number;
};

export type PlayerRecord = {
  id: string;
  token: string;
  name: string;
  secretId: string | null;
  eliminated: string[];
  history: string[][];
  ready: boolean;
  lastSeen: number;
  guessesLeft: number;
  guessLocked: boolean;
};

export type RoomState = {
  code: string;
  status: RoomStatus;
  gameId: string;
  ranked: boolean;
  players: PlayerRecord[];
  lobbyId?: string;
  joinRequests?: JoinRequest[];
  qa: QaEntry[];
  turnPlayerId: string | null;
  firstPlayerId: string | null;
  redemption: boolean;
  winnerId: string | null;
  outcome: "win" | "tie" | null;
  lastGuess: { byId: string; characterId: string; correct: boolean } | null;
  tieProposedBy: string | null;
  rematchVotes: string[];
  leaderboardApplied: boolean;
  createdAt: number;
};

export type PublicPlayer = {
  id: string;
  name: string;
  ready: boolean;
  hasSecret: boolean;
  eliminatedCount: number;
  connected: boolean;
  guessesLeft: number;
};

export type PublicRoom = {
  code: string;
  status: RoomStatus;
  ranked: boolean;
  version: number;
  you: {
    id: string;
    name: string;
    secretId: string | null;
    eliminated: string[];
    ready: boolean;
    canUndo: boolean;
    guessesLeft: number;
    guessLimit: number;
    guessLocked: boolean;
    goesFirst: boolean;
  };
  opponent: PublicPlayer | null;
  qa: QaEntry[];
  turnPlayerId: string | null;
  firstPlayerId: string | null;
  redemption: boolean;
  outcome: "win" | "tie" | null;
  winnerId: string | null;
  lastGuess: { byId: string; characterId: string; correct: boolean } | null;
  tieProposedBy: string | null;
  rematchVotes: string[];
  reveal: { you: string | null; opponent: string | null } | null;
  joinRequests: { id: string; name: string }[];
};

export type OpenRoom = {
  lobbyId: string;
  hostName: string;
  ranked: boolean;
};

export type LeaderboardRow = {
  id: string;
  name: string;
  wins: number;
  losses: number;
  ties: number;
  gamesPlayed: number;
  winPct: number;
};
