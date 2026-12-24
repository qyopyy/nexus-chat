/** Nearby place lookup for Wump. Overpass first (a mirror that answers), Nominatim if every mirror fails. */

export type NearbyPlace = {
  id: string;
  name: string;
  kind: string;
  lat: number;
  lng: number;
  address: string | null;
  open: string | null;
  website: string | null;
};

const CATS: Record<string, { q: string[]; nominatim: string }> = {
  coffee: { q: ['nwr["amenity"="cafe"]'], nominatim: "cafe" },
  food: { q: ['nwr["amenity"~"^(restaurant|fast_food)$"]'], nominatim: "restaurant" },
  bars: { q: ['nwr["amenity"~"^(bar|pub|nightclub)$"]'], nominatim: "pub" },
  parks: { q: ['nwr["leisure"~"^(park|garden)$"]["name"]'], nominatim: "park" },
  transit: { q: ['nwr["public_transport"="station"]', 'nwr["railway"~"^(station|subway_entrance|tram_stop)$"]'], nominatim: "station" },
  shops: { q: ['nwr["shop"~"^(supermarket|convenience|mall|clothes)$"]'], nominatim: "supermarket" },
  charging: { q: ['nwr["amenity"="charging_station"]'], nominatim: "charging station" },
  fuel: { q: ['nwr["amenity"="fuel"]'], nominatim: "fuel" },
  music: { q: ['nwr["amenity"~"^(music_venue|nightclub)$"]', 'nwr["shop"="music"]'], nominatim: "music" },
  wifi: { q: ['nwr["internet_access:fee"="no"]', 'nwr["internet_access"="wlan"]["fee"!="yes"]'], nominatim: "wifi" },
  pharmacy: { q: ['nwr["amenity"="pharmacy"]'], nominatim: "pharmacy" },
  hospital: { q: ['nwr["amenity"~"^(hospital|clinic|doctors|dentist)$"]'], nominatim: "hospital" },
  atm: { q: ['nwr["amenity"~"^(atm|bank)$"]'], nominatim: "atm" },
  parking: { q: ['nwr["amenity"="parking"]'], nominatim: "parking" },
  hotel: { q: ['nwr["tourism"~"^(hotel|hostel|guest_house|apartment)$"]'], nominatim: "hotel" },
  gym: { q: ['nwr["leisure"~"^(fitness_centre|sports_centre)$"]'], nominatim: "gym" },
  cinema: { q: ['nwr["amenity"="cinema"]'], nominatim: "cinema" },
  museum: { q: ['nwr["tourism"~"^(museum|gallery|attraction|viewpoint)$"]'], nominatim: "museum" },
};

/** overpass-api.de is often at capacity (HTTP 502). The French mirror answers. */
const MIRRORS = ["https://overpass.openstreetmap.fr/api/interpreter", "https://overpass-api.de/api/interpreter"];
const UA = "NexusWump/1.0 (https://nexusproject.cc; wump-map@nexusproject.cc)";

const PHRASE: Record<string, string> = {
  coffee: "coffee",
  cafe: "coffee",
  kave: "coffee",
  kavezo: "coffee",
  food: "food",
  restaurant: "food",
  restaurants: "food",
  etterem: "food",
  etteremet: "food",
  bufe: "food",
  pizza: "food",
  burger: "food",
  bar: "bars",
  bars: "bars",
  pub: "bars",
  kocsma: "bars",
  park: "parks",
  parks: "parks",
  transit: "transit",
  station: "transit",
  metro: "transit",
  shop: "shops",
  shops: "shops",
  supermarket: "shops",
  bolt: "shops",
  charging: "charging",
  charger: "charging",
  fuel: "fuel",
  petrol: "fuel",
  benzin: "fuel",
  benzinkut: "fuel",
  music: "music",
  wifi: "wifi",
  "wi fi": "wifi",
  "free wifi": "wifi",
  pharmacy: "pharmacy",
  drugstore: "pharmacy",
  gyogyszertar: "pharmacy",
  patika: "pharmacy",
  hospital: "hospital",
  clinic: "hospital",
  doctor: "hospital",
  dentist: "hospital",
  korhaz: "hospital",
  atm: "atm",
  bank: "atm",
  cash: "atm",
  bankautomata: "atm",
  parking: "parking",
  parkolo: "parking",
  hotel: "hotel",
  hostel: "hotel",
  szallas: "hotel",
  gym: "gym",
  fitness: "gym",
  edzoterem: "gym",
  cinema: "cinema",
  movie: "cinema",
  movies: "cinema",
  mozi: "cinema",
  museum: "museum",
  gallery: "museum",
  muzeum: "museum",
  "coffee near me": "coffee",
  "food near me": "food",
};

const FILL = new Set(["near", "me", "nearby", "around", "a", "the", "in", "my"]);

export function knownNearbyCat(cat: string): boolean {
  return cat in CATS;
}

export function nearbyCats(): { id: string; label: string }[] {
  const labels: Record<string, string> = {
    coffee: "Coffee",
    food: "Food",
    bars: "Bars",
    parks: "Parks",
    transit: "Transit",
    shops: "Shops",
    charging: "Charging",
    fuel: "Fuel",
    music: "Music",
    wifi: "Free Wi-Fi",
    pharmacy: "Pharmacy",
    hospital: "Health",
    atm: "ATM & banks",
    parking: "Parking",
    hotel: "Stay",
    gym: "Gym",
    cinema: "Cinema",
    museum: "Sights",
  };
  return Object.keys(CATS).map((id) => ({ id, label: labels[id] ?? id }));
}

/** "coffee", "kávé", "coffee near me" are a nearby category. A place name is not. */
export function categoryOf(q: string): string | null {
  const compact = q
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
  if (!compact || compact.length > 40) return null;
  if (PHRASE[compact]) return PHRASE[compact];
  const words = compact.split(" ").filter((w) => !FILL.has(w));
  if (words.length !== 1) return null;
  return PHRASE[words[0]] ?? null;
}

/**
 * Search radius for a category. With no request, everything starts at 1.2 km.
 * A requested radius is honoured for every category (the client widens
 * 1.2 → 5 → 15 km until something turns up) and clamped to [400, 15000];
 * chargers and fuel keep their 1.2 km floor. Before v1.85.0 every
 * non-charging category was silently pinned to 1.2 km, so the chips could
 * never find anything further away.
 */
export function nearbyRadius(cat: string, requested: number | null): number {
  const wide = cat === "charging" || cat === "fuel";
  if (requested == null || !Number.isFinite(requested) || requested <= 0) return 1200;
  return Math.max(wide ? 1200 : 400, Math.min(15_000, Math.round(requested)));
}

/** Nominatim viewbox: left, top, right, bottom. */
export function nearbyViewBox(lat: number, lng: number, radiusM: number): string {
  const dLat = radiusM / 111_320;
  const dLng = radiusM / (111_320 * Math.max(0.2, Math.cos((lat * Math.PI) / 180)));
  return `${lng - dLng},${lat + dLat},${lng + dLng},${lat - dLat}`;
}

function metres(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const r = 6_371_000;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(bLat - aLat);
  const dLng = rad(bLng - aLng);
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(dLng / 2) ** 2;
  return 2 * r * Math.asin(Math.min(1, Math.sqrt(s)));
}

type OverpassEl = { type: string; id: number; lat?: number; lon?: number; center?: { lat: number; lon: number }; tags?: Record<string, string> };

function fromElements(elements: OverpassEl[], cat: string): NearbyPlace[] {
  const wide = cat === "charging" || cat === "fuel";
  return elements
    .map((e): NearbyPlace | null => {
      const lat = e.lat ?? e.center?.lat;
      const lng = e.lon ?? e.center?.lon;
      const t = e.tags ?? {};
      const name = t.name || (cat === "wifi" ? "Free Wi-Fi" : wide ? t.operator || t.brand || (cat === "charging" ? "Charging station" : "Fuel station") : "");
      if (lat == null || lng == null || !name) return null;
      const addr = [[t["addr:street"], t["addr:housenumber"]].filter(Boolean).join(" "), t["addr:city"]].filter(Boolean).join(", ") || null;
      const site = t.website || t["contact:website"] || null;
      return {
        id: `${e.type[0]}${e.id}`,
        name,
        kind: String(t.amenity || t.leisure || t.shop || t.railway || t.public_transport || cat).replace(/_/g, " "),
        lat,
        lng,
        address: addr,
        open: t.opening_hours ?? null,
        website: site && /^https?:\/\//.test(site) ? site : null,
      };
    })
    .filter((x): x is NearbyPlace => !!x)
    .slice(0, 40);
}

async function overpass(url: string, ql: string, cat: string, timeoutMs: number): Promise<NearbyPlace[]> {
  const r = await fetch(url, {
    method: "POST",
    headers: { "User-Agent": UA, "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: `data=${encodeURIComponent(ql)}`,
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!r.ok) throw new Error(`overpass ${r.status}`);
  const text = await r.text();
  if (!text.trim().startsWith("{")) throw new Error("overpass not json");
  const j = JSON.parse(text) as { elements?: OverpassEl[]; remark?: string };
  if (j.remark && !j.elements) throw new Error(j.remark);
  return fromElements(j.elements ?? [], cat);
}

type NominatimRow = {
  osm_type?: string;
  osm_id?: number;
  lat?: string;
  lon?: string;
  name?: string;
  display_name?: string;
  type?: string;
  category?: string;
  address?: { road?: string; house_number?: string; city?: string; town?: string; village?: string };
};

async function fromNominatim(at: [number, number], cat: string, radius: number): Promise<NearbyPlace[]> {
  const spec = CATS[cat];
  if (!spec) return [];
  const u = new URL("https://nominatim.openstreetmap.org/search");
  u.searchParams.set("format", "jsonv2");
  u.searchParams.set("limit", "20");
  u.searchParams.set("q", spec.nominatim);
  u.searchParams.set("bounded", "1");
  u.searchParams.set("addressdetails", "1");
  u.searchParams.set("viewbox", nearbyViewBox(at[0], at[1], radius));
  const r = await fetch(u, { headers: { "User-Agent": UA, Accept: "application/json" }, signal: AbortSignal.timeout(12_000) });
  if (!r.ok) throw new Error(`nominatim ${r.status}`);
  const rows = (await r.json()) as NominatimRow[];
  return rows
    .map((row): NearbyPlace | null => {
      const lat = Number(row.lat);
      const lng = Number(row.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
      if (metres(at[0], at[1], lat, lng) > radius * 1.2) return null;
      const name = row.name || row.display_name?.split(",")[0]?.trim() || "";
      if (!name) return null;
      const a = row.address;
      const street = [a?.road, a?.house_number].filter(Boolean).join(" ");
      const city = a?.city || a?.town || a?.village || "";
      const address = [street, city].filter(Boolean).join(", ") || null;
      return {
        id: `${(row.osm_type ?? "x")[0]}${row.osm_id ?? `${lat},${lng}`}`,
        name,
        kind: (row.type || row.category || cat).replace(/_/g, " "),
        lat,
        lng,
        address,
        open: null,
        website: null,
      };
    })
    .filter((x): x is NearbyPlace => !!x)
    .slice(0, 40);
}

/** Places of one category around a point. Throws only when every source failed. An empty list means nothing was tagged nearby. */
export async function placesNear(at: [number, number], cat: string, radius: number): Promise<NearbyPlace[]> {
  const spec = CATS[cat];
  if (!spec) return [];
  const around = `(around:${Math.round(radius)},${at[0]},${at[1]})`;
  // Wider searches scan more data, so the query gets more time — and the
  // fetch must outlive the query timeout. Before v1.85.0 the fetch aborted
  // at 8 s while the query allowed itself 12 s, so slow mirrors were cut
  // off mid-answer and the search fell through to the weaker fallback.
  const qlTimeoutS = radius > 6000 ? 25 : 12;
  const ql = `[out:json][timeout:${qlTimeoutS}];(${spec.q.map((q) => `${q}${around};`).join("")});out center tags 40;`;
  let last: unknown;
  for (const url of MIRRORS) {
    try {
      return await overpass(url, ql, cat, (qlTimeoutS + 8) * 1000);
    } catch (err) {
      last = err;
    }
  }
  try {
    return await fromNominatim(at, cat, radius);
  } catch (err) {
    throw last instanceof Error ? last : err instanceof Error ? err : new Error("Nearby search failed");
  }
}
