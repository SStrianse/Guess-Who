import { cleanName } from "./characters";
import { sql } from "./db";

export type OnlinePlayer = {
  name: string;
};

const ONLINE_SECONDS = 20;
const KEEP = 80;

export async function listOnline(): Promise<OnlinePlayer[]> {
  await sql(`delete from presence where last_seen < now() - interval '30 seconds'`);
  const rows = await sql<{ name: string }>(
    `select name from presence
     where last_seen >= now() - ($1 || ' seconds')::interval
     order by lower(name) asc, name asc
     limit $2`,
    [String(ONLINE_SECONDS), KEEP],
  );
  return rows.map((row) => ({ name: row.name }));
}

export async function touchPresence(idRaw: string, nameRaw: string): Promise<void> {
  const id = idRaw.trim();
  const name = cleanName(nameRaw);
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(id)) {
    throw Object.assign(new Error("Missing player id"), { status: 400 });
  }
  if (!name) throw Object.assign(new Error("Pick a name to show up online"), { status: 400 });

  await sql(
    `insert into presence (id, name, last_seen)
     values ($1, $2, now())
     on conflict (id) do update set name = excluded.name, last_seen = now()`,
    [id, name],
  );
  await sql(
    `delete from presence
     where last_seen < now() - interval '30 seconds'
        or id in (
          select id from presence
          order by last_seen desc
          offset $1
        )`,
    [KEEP],
  );
}
