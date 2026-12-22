import { createHash } from "node:crypto";
import { sql } from "./db";

export function clientKey(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "";
  const real = request.headers.get("x-real-ip")?.trim() ?? "";
  const raw = forwarded || real || "shared";
  return createHash("sha256").update(raw).digest("hex").slice(0, 24);
}

export async function takeLimit(
  bucket: string,
  max: number,
  windowMinutes: number,
  message = "Too many new games right now. Try again in a few minutes.",
): Promise<void> {
  const rows = await sql<{ count: number; window_start: string }>(
    `insert into write_limits (bucket, window_start, count)
     values ($1, now(), 1)
     on conflict (bucket) do update set
       count = case
         when write_limits.window_start < now() - ($2 || ' minutes')::interval then 1
         else write_limits.count + 1
       end,
       window_start = case
         when write_limits.window_start < now() - ($2 || ' minutes')::interval then now()
         else write_limits.window_start
       end
     returning count, window_start`,
    [bucket, String(windowMinutes)],
  );
  if ((rows[0]?.count ?? 0) > max) {
    throw Object.assign(new Error(message), { status: 429 });
  }
}
