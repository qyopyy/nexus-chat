/** Pins you save on the map. They stay on this device. */

export type SavedPin = { id: string; name: string; lat: number; lng: number; at: number };

export function addMapPin(list: SavedPin[], pin: { name: string; lat: number; lng: number }, now: number): { list: SavedPin[]; error: string | null } {
  const name = pin.name.trim().slice(0, 80);
  if (!name) return { list, error: "Name the pin." };
  if (![pin.lat, pin.lng].every((n) => Number.isFinite(n)) || Math.abs(pin.lat) > 90 || Math.abs(pin.lng) > 180) {
    return { list, error: "That pin is not on the map." };
  }
  const next: SavedPin = { id: `pin-${now}`, name, lat: pin.lat, lng: pin.lng, at: now };
  return { list: [next, ...list.filter((row) => !(row.name === name && row.lat === pin.lat && row.lng === pin.lng))].slice(0, 40), error: null };
}

export function removeMapPin(list: SavedPin[], id: string) {
  return list.filter((row) => row.id !== id);
}
