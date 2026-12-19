import type { Profile } from "./types";

export type Account = {
  slot: string;
  id: string;
  name: string;
  email: string;
  role: Profile["role"];
};

// The directory is only for display. Session storage and renewal belong to Supabase.
export type Directory = { slot: string; owner: string; others: Account[] };
const validSlot = (value: unknown): value is string =>
  typeof value === "string" && /^(default|[0-9a-f-]{36})$/.test(value);

export function readDirectory(raw: string | null): Directory {
  const empty = { slot: "default", owner: "", others: [] };
  if (!raw) return empty;
  try {
    const data = JSON.parse(raw);
    if (!validSlot(data.slot) || typeof data.owner !== "string" || !Array.isArray(data.others)) return empty;
    const others = data.others.filter((entry: Account) =>
      entry && validSlot(entry.slot) && entry.slot !== data.slot && entry.id !== data.owner &&
      typeof entry.name === "string" && typeof entry.id === "string" && typeof entry.email === "string" &&
      ["admin", "agronomist", "farmer"].includes(entry.role));
    return { slot: data.slot, owner: data.owner, others };
  } catch {
    return empty;
  }
}

export function selectAccount(directory: Directory, current: Account, target: Account): Directory {
  if (directory.slot !== current.slot || (directory.owner && directory.owner !== current.id))
    throw new Error("La cuenta activa cambió. Vuelve a abrir el menú.");
  if (target.id === current.id || target.slot === current.slot)
    throw new Error("Ya estás usando esta cuenta.");
  return {
    slot: target.slot,
    owner: target.id,
    others: [current, ...directory.others.filter(a => a.id !== target.id && a.slot !== target.slot)],
  };
}
