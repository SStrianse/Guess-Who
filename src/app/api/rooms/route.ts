import { errorResponse, json } from "@/lib/http";
import { createRoom, joinRoom } from "@/lib/rooms";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { name?: string; code?: string; join?: boolean };
    if (body.join) {
      const result = await joinRoom(String(body.code ?? ""), String(body.name ?? ""));
      return json(result);
    }
    const result = await createRoom(String(body.name ?? ""));
    return json(result);
  } catch (error) {
    return errorResponse(error);
  }
}
