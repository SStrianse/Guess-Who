"use client";

import { CHARACTERS, characterById } from "@/lib/characters";

type BoardProps = {
  eliminated: string[];
  onFlip?: (id: string) => void;
  selectable?: boolean;
  selectedId?: string | null;
  onSelect?: (id: string) => void;
  tone?: "red" | "blue";
  title: string;
  subtitle?: string;
};

export function Board({
  eliminated,
  onFlip,
  selectable,
  selectedId,
  onSelect,
  tone = "red",
  title,
  subtitle,
}: BoardProps) {
  const remaining = CHARACTERS.length - eliminated.length;

  return (
    <section className={`board-frame ${tone === "blue" ? "blue-board" : ""}`}>
      <div className="board-head">
        <div>
          <h2>{title}</h2>
          {subtitle ? <div>{subtitle}</div> : null}
        </div>
        <div className="stat-pills">
          <span className="pill">{remaining} left</span>
          <span className="pill">{eliminated.length} down</span>
        </div>
      </div>
      <div className="grid">
        {CHARACTERS.map((character) => {
          const down = eliminated.includes(character.id);
          const selected = selectedId === character.id;
          return (
            <button
              key={character.id}
              type="button"
              className={`card ${down ? "flipped" : ""} ${selected ? "selected" : ""}`}
              onClick={() => {
                if (selectable) onSelect?.(character.id);
                else onFlip?.(character.id);
              }}
              aria-pressed={down}
              aria-label={`${character.name}${down ? ", eliminated" : ""}`}
            >
              <div className="card-inner">
                <div className="face">
                  <img src={character.image} alt={character.name} />
                  <div className="nameplate">
                    {character.name}
                    {character.alias ? <small>{character.alias}</small> : null}
                  </div>
                </div>
                <div className="back">?</div>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}

export function SecretPeek({ secretId, hidden }: { secretId: string | null; hidden?: boolean }) {
  const character = characterById(secretId);
  if (!character) return <div className="secret-banner">No secret person yet.</div>;
  if (hidden) {
    return <div className="secret-banner">Your person is hidden. Hold Peek if you forgot.</div>;
  }
  return (
    <div className="secret-banner peek">
      <img src={character.image} alt="" />
      <div>
        Your person: <strong>{character.name}</strong>
        {character.alias ? ` (${character.alias})` : ""}
      </div>
    </div>
  );
}
