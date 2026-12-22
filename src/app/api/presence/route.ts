import { errorResponse, json } from "@/lib/http";
import { takeLimit } from "@/lib/limits";
import { listOnline, touchPresence } from "@/lib/presence";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return json({ players: await listOnline() });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { id?: string; name?: string };
    const id = String(body.id ?? "");
    await takeLimit(`presence:${id.slice(0, 64)}`, 30, 1, "Too many online updates right now.");
    await touchPresence(id, String(body.name ?? ""));
    return json({ players: await listOnline() });
  } catch (error) {
    return errorResponse(error);
  }
}
