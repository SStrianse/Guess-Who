import { cleanName } from "@/lib/characters";
import { errorResponse, json } from "@/lib/http";
import { listLeaderboard, recordMatch } from "@/lib/leaderboard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const rows = await listLeaderboard();
    return json({ rows });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      gameId?: string;
      playerA?: string;
      playerB?: string;
      outcome?: "a" | "b" | "tie";
      mode?: string;
    };
    const gameId = String(body.gameId ?? "").slice(0, 80);
    const playerA = cleanName(String(body.playerA ?? ""));
    const playerB = cleanName(String(body.playerB ?? ""));
    const outcome = body.outcome;
    if (!gameId || !playerA || !playerB || (outcome !== "a" && outcome !== "b" && outcome !== "tie")) {
      return json({ error: "Missing match result" }, 400);
    }
    if (playerA.toLowerCase() === playerB.toLowerCase()) {
      return json({ error: "Players need different names" }, 400);
    }
    const applied = await recordMatch({
      gameId,
      mode: body.mode === "pass" ? "pass" : "local",
      playerA,
      playerB,
      outcome,
    });
    const rows = await listLeaderboard();
    return json({ applied, rows });
  } catch (error) {
    return errorResponse(error);
  }
}
