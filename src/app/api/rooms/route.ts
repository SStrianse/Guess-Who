import { errorResponse, json } from "@/lib/http";
import { clientKey, takeLimit } from "@/lib/limits";
import { createRoom, joinRoom } from "@/lib/rooms";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { name?: string; code?: string; join?: boolean; ranked?: boolean };
    if (body.join) {
      const result = await joinRoom(String(body.code ?? ""), String(body.name ?? ""));
      return json(result);
    }
    await takeLimit(`room:${clientKey(request)}`, 12, 10);
    const result = await createRoom(String(body.name ?? ""), body.ranked !== false);
    return json(result);
  } catch (error) {
    return errorResponse(error);
  }
}
