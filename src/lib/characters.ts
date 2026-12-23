import { withBasePath } from "./paths";

export type Character = {
  id: string;
  name: string;
  alias?: string;
  image: string;
};

/** Board order from the class slides, left to right, top to bottom. */
const CHARACTER_DEFS: Character[] = [
  { id: "sean", name: "Sean", image: "/characters/sean.webp" },
  { id: "owen", name: "Owen", alias: "King O", image: "/characters/owen.webp" },
  { id: "lily", name: "Lily", image: "/characters/lily.webp" },
  { id: "vish", name: "Vish", image: "/characters/vish.webp" },
  { id: "emma", name: "Emma", image: "/characters/emma.webp" },
  { id: "cam", name: "Cam", image: "/characters/cam.webp" },
  { id: "judy", name: "Judy", image: "/characters/judy.webp" },
  { id: "ted", name: "Ted", image: "/characters/ted.webp" },
  { id: "julianna", name: "Julianna", image: "/characters/julianna.webp" },
  { id: "briana", name: "Briana", image: "/characters/briana.webp" },
  { id: "zack", name: "Zack", image: "/characters/zack.webp" },
  { id: "sweezy", name: "Sweezy", image: "/characters/sweezy.webp" },
  { id: "fred", name: "Fred", image: "/characters/fred.webp" },
  { id: "vega", name: "Vega", image: "/characters/vega.webp" },
  { id: "ward", name: "Ward", image: "/characters/ward.webp" },
  { id: "ak", name: "Ak", image: "/characters/ak.webp" },
  { id: "gabby", name: "Gabby", image: "/characters/gabby.webp" },
  { id: "blair", name: "Blair", image: "/characters/blair.webp" },
  { id: "dolan", name: "Dolan", image: "/characters/dolan.webp" },
  { id: "maddie", name: "Maddie", image: "/characters/maddie.webp" },
  { id: "nat", name: "Nat", image: "/characters/nat.webp" },
  { id: "dave", name: "Dave", image: "/characters/dave.webp" },
  { id: "hendy", name: "hendy", image: "/characters/hendy.webp" },
  { id: "nick", name: "Nick", image: "/characters/nick.webp" },
  { id: "joe", name: "Joe", image: "/characters/joe.webp" },
  { id: "ryan", name: "Ryan", image: "/characters/ryan.webp" },
  { id: "trey", name: "Trey", image: "/characters/trey.webp" },
  { id: "ava", name: "Ava", image: "/characters/ava.webp" },
  { id: "mia", name: "Mia", image: "/characters/mia.webp" },
  { id: "kat", name: "Kat", image: "/characters/kat.webp" },
];

export const CHARACTERS: Character[] = CHARACTER_DEFS.map((character) => ({
  ...character,
  image: withBasePath(character.image),
}));

export const CHARACTER_IDS = new Set(CHARACTERS.map((c) => c.id));

export function guessLimit(ranked: boolean): number {
  return ranked ? 2 : 3;
}

export function characterById(id: string | null | undefined): Character | undefined {
  if (!id) return undefined;
  return CHARACTERS.find((c) => c.id === id);
}

export const ROSTER_NAMES = [
  "Vish🐟",
  "Sean",
  "Ted",
  "Owen",
  "Fred",
  "Ak",
  "Evan",
  "Emma",
  "Zack",
  "Wyka",
  "Dolan",
  "Dunham",
  "Drew",
  "Tuna",
  "Ryan",
  "Nate L",
  "Trey",
  "Joey",
  "Judy",
  "Lily",
  "Cam",
  "Sweezy",
  "Vega",
  "Ward",
  "Gabby",
  "Blair",
  "Nat",
  "Ava",
  "Dave",
  "hendy",
  "Nick",
  "Joe",
  "Julianna",
  "Mia",
  "Briana",
  "Maddie",
  "Kat",
];

export function nameKey(name: string): string {
  return name
    .normalize("NFKC")
    .replace(/[\u{1F300}-\u{1FAFF}]/gu, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

export function cleanName(name: string): string {
  return name.replace(/\s+/g, " ").trim().slice(0, 24);
}
