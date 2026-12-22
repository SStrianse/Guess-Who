import { errorResponse, json } from "@/lib/http";
import { clientKey, takeLimit } from "@/lib/limits";
import { endPassTurn, guessPass, markPassAsked, pickPassSecret, startPassMatch, tiePass } from "@/lib/pass";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      action?: string;
      matchId?: string;
      token?: string;
      seat?: number;
      characterId?: string;
      playerA?: string;
      playerB?: string;
      ranked?: boolean;
    };
    const action = String(body.action ?? "");

    if (action === "start") {
      await takeLimit(`pass:${clientKey(request)}`, 20, 10);
      const started = await startPassMatch(String(body.playerA ?? ""), String(body.playerB ?? ""), body.ranked !== false);
      return json(started);
    }

    const matchId = String(body.matchId ?? "");
    const token = String(body.token ?? "");
    if (!matchId || !token) return json({ error: "Missing match token" }, 401);

    if (action === "pick") {
      await pickPassSecret(matchId, token, Number(body.seat), String(body.characterId ?? ""));
      return json({ ok: true });
    }
    if (action === "guess") {
      const result = await guessPass(matchId, token, Number(body.seat), String(body.characterId ?? ""));
      return json(result);
    }
    if (action === "asked") {
      await markPassAsked(matchId, token, Number(body.seat));
      return json({ ok: true });
    }
    if (action === "endTurn") {
      await endPassTurn(matchId, token, Number(body.seat));
      return json({ ok: true });
    }
    if (action === "tie") {
      await tiePass(matchId, token);
      return json({ winner: "tie" });
    }
    return json({ error: "Unknown action" }, 400);
  } catch (error) {
    return errorResponse(error);
  }
}
