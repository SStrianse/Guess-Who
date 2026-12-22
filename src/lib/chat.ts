import { randomUUID } from "node:crypto";
import { cleanName } from "./characters";
import { sql } from "./db";

export type ChatMessage = {
  id: string;
  name: string;
  text: string;
  createdAt: number;
};

type ChatRow = {
  id: string;
  name: string;
  text: string;
  created_at: string | Date;
};

const KEEP = 80;

function toMessage(row: ChatRow): ChatMessage {
  return {
    id: row.id,
    name: row.name,
    text: row.text,
    createdAt: new Date(row.created_at).getTime(),
  };
}

export async function listLobbyChat(): Promise<ChatMessage[]> {
  const rows = await sql<ChatRow>(
    "select id, name, text, created_at from lobby_chat order by created_at desc limit $1",
    [KEEP],
  );
  return rows.map(toMessage).reverse();
}

export async function postLobbyChat(nameRaw: string, textRaw: string): Promise<ChatMessage> {
  const name = cleanName(nameRaw);
  const text = textRaw.replace(/\s+/g, " ").trim().slice(0, 200);
  if (!name) throw Object.assign(new Error("Pick a name to chat"), { status: 400 });
  if (!text) throw Object.assign(new Error("Type a message"), { status: 400 });

  const id = randomUUID();
  const rows = await sql<ChatRow>(
    `insert into lobby_chat (id, name, text)
     values ($1, $2, $3)
     returning id, name, text, created_at`,
    [id, name, text],
  );
  await sql(
    `delete from lobby_chat
     where created_at < (
       select created_at from lobby_chat order by created_at desc offset $1 limit 1
     )`,
    [KEEP - 1],
  );
  return toMessage(rows[0]);
}
