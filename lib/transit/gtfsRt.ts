// Minimal GTFS-Realtime (protobuf) reader: vehicle positions and trip delays. Enough for MÁV/BKK/Volán feeds, no dependency.
export type RtVehicle = { id: string; tripId: string; routeId: string; lat: number; lng: number; bearing: number | null; speed: number | null; ts: number; label: string };
export type RtDelay = { tripId: string; routeId: string; delay: number };
export type RtFeed = { vehicles: RtVehicle[]; delays: RtDelay[]; ts: number };

type Field = { n: number; w: number; v: number; b?: Uint8Array };
const td = new TextDecoder();

function* fields(buf: Uint8Array): Generator<Field> {
  let i = 0;
  const varint = (): number => {
    // values up to 2^53 are exact as numbers; longer ones (negative int32/int64) go through BigInt and come back signed
    const start = i;
    let r = 0;
    let mul = 1;
    for (let k = 0; k < 10; k++) {
      if (i >= buf.length) throw new Error("truncated");
      const b = buf[i++];
      r += (b & 0x7f) * mul;
      if (!(b & 0x80)) {
        if (k < 7) return r;
        let x = 0n;
        for (let j = start, sh = 0n; j < i; j++, sh += 7n) x |= BigInt(buf[j] & 0x7f) << sh;
        return Number(BigInt.asIntN(64, x));
      }
      mul *= 128;
    }
    throw new Error("bad varint");
  };
  while (i < buf.length) {
    const key = varint();
    const n = Math.floor(key / 8);
    const w = key % 8;
    if (w === 0) yield { n, w, v: varint() };
    else if (w === 1) {
      i += 8;
      yield { n, w, v: 0 };
    } else if (w === 5) {
      if (i + 4 > buf.length) throw new Error("truncated");
      yield { n, w, v: new DataView(buf.buffer, buf.byteOffset + i, 4).getFloat32(0, true), b: buf.subarray(i, i + 4) };
      i += 4;
    } else if (w === 2) {
      const len = varint();
      if (i + len > buf.length) throw new Error("truncated");
      yield { n, w, v: len, b: buf.subarray(i, i + len) };
      i += len;
    } else throw new Error("unsupported wire type");
  }
}
const str = (f: Field) => (f.b ? td.decode(f.b) : "");
const signed = (f: Field) => (f.v > 0x7fffffff && f.v < 0x100000000 ? f.v - 0x100000000 : f.v);

function tripDesc(b: Uint8Array): { tripId: string; routeId: string } {
  let tripId = "";
  let routeId = "";
  for (const f of fields(b)) {
    if (f.n === 1) tripId = str(f);
    else if (f.n === 5) routeId = str(f);
  }
  return { tripId, routeId };
}

/** Reads a FeedMessage. Throws on garbage so the caller can keep the last good feed. */
export function decodeFeed(buf: Uint8Array): RtFeed {
  const out: RtFeed = { vehicles: [], delays: [], ts: 0 };
  for (const top of fields(buf)) {
    if (top.n === 1 && top.b) {
      for (const h of fields(top.b)) if (h.n === 3 && h.w === 0) out.ts = h.v;
      continue;
    }
    if (top.n !== 2 || !top.b) continue;
    let entityId = "";
    let veh: Uint8Array | undefined;
    let upd: Uint8Array | undefined;
    for (const e of fields(top.b)) {
      if (e.n === 1) entityId = str(e);
      else if (e.n === 3) upd = e.b;
      else if (e.n === 4) veh = e.b;
    }
    if (veh) {
      let trip = { tripId: "", routeId: "" };
      let lat = NaN, lng = NaN;
      let bearing: number | null = null;
      let speed: number | null = null;
      let ts = 0;
      let id = entityId;
      let label = "";
      for (const f of fields(veh)) {
        if (f.n === 1 && f.b) trip = tripDesc(f.b);
        else if (f.n === 2 && f.b) {
          for (const p of fields(f.b)) {
            if (p.n === 1 && p.w === 5) lat = p.v;
            else if (p.n === 2 && p.w === 5) lng = p.v;
            else if (p.n === 3 && p.w === 5) bearing = p.v;
            else if (p.n === 5 && p.w === 5) speed = p.v;
          }
        } else if (f.n === 5 && f.w === 0) ts = f.v;
        else if (f.n === 8 && f.b) {
          for (const d of fields(f.b)) {
            if (d.n === 1) id = str(d) || id;
            else if (d.n === 2) label = str(d);
          }
        }
      }
      if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && (lat !== 0 || lng !== 0)) out.vehicles.push({ id, tripId: trip.tripId, routeId: trip.routeId, lat, lng, bearing, speed, ts, label });
    }
    if (upd) {
      let trip = { tripId: "", routeId: "" };
      let delay: number | null = null;
      let stopDelay: number | null = null;
      for (const f of fields(upd)) {
        if (f.n === 1 && f.b) trip = tripDesc(f.b);
        else if (f.n === 5 && f.w === 0) delay = signed(f);
        else if (f.n === 2 && f.b) {
          // the first stop time update that carries a delay is a good-enough summary
          if (stopDelay == null) {
            for (const s of fields(f.b)) {
              if ((s.n === 2 || s.n === 3) && s.b) for (const ev of fields(s.b)) if (ev.n === 1 && ev.w === 0) stopDelay = signed(ev);
            }
          }
        }
      }
      const d = delay ?? stopDelay;
      if (trip.tripId && d != null) out.delays.push({ tripId: trip.tripId, routeId: trip.routeId, delay: d });
    }
  }
  return out;
}
