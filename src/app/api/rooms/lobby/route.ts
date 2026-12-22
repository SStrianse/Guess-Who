import { errorResponse, json, readToken } from "@/lib/http";
import { clientKey, takeLimit } from "@/lib/limits";
import { cancelJoinRequest, listOpenRooms, readJoinRequest, requestJoin } from "@/lib/rooms";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const requestId = url.searchParams.get("requestId")?.trim() ?? "";
    if (requestId) {
      const result = await readJoinRequest(
        url.searchParams.get("lobbyId") ?? "",
        requestId,
        readToken(request),
      );
      return json(result);
    }
    return json({ rooms: await listOpenRooms() });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      lobbyId?: string;
      name?: string;
      requestId?: string;
      cancel?: boolean;
    };
    if (body.cancel) {
      await cancelJoinRequest(String(body.lobbyId ?? ""), String(body.requestId ?? ""), readToken(request));
      return json({ ok: true });
    }
    await takeLimit(`join-request:${clientKey(request)}`, 10, 1, "Too many join requests right now. Try again in a minute.");
    const result = await requestJoin(String(body.lobbyId ?? ""), String(body.name ?? ""));
    return json(result);
  } catch (error) {
    return errorResponse(error);
  }
}
