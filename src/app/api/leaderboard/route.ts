import { errorResponse, json } from "@/lib/http";
import { listLeaderboard } from "@/lib/leaderboard";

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
