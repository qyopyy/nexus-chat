export const ACCENTS = [
  { id: "teal", hex: "#5eead4" },
  { id: "gold", hex: "#f0b232" },
  { id: "violet", hex: "#a78bfa" },
  { id: "rose", hex: "#fb7185" },
] as const;

export function accentById(id: string) {
  return ACCENTS.find((item) => item.id === id) ?? ACCENTS[0];
}
