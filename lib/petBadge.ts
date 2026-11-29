// What Nexus Map needs to know about your pet to show it at your house. Nexus Pet writes this; the map only reads it.
export type PetBadge = { emoji: string; name: string; level: number };
const KEY = "nx.pet.badge";
export function loadPetBadge(): PetBadge | null {
  try {
    const r = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<PetBadge> | null;
    if (!r || typeof r.emoji !== "string" || !r.emoji || typeof r.name !== "string") return null;
    return { emoji: r.emoji.slice(0, 8), name: r.name.slice(0, 24), level: Math.max(1, Math.round(Number(r.level) || 1)) };
  } catch {
    return null;
  }
}
export function savePetBadge(b: PetBadge | null) {
  try {
    if (b) localStorage.setItem(KEY, JSON.stringify(b));
    else localStorage.removeItem(KEY);
    window.dispatchEvent(new CustomEvent("nx-pet"));
  } catch {
    /* private mode */
  }
}
