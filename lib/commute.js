// Drive times from listings to the user's commute points.
//
// Two free services, no API keys:
//   - Nominatim (OpenStreetMap) turns a typed address into a map point. Policy: at most 1 request a
//     second and a User-Agent that names the app. We only call it when someone adds a point.
//   - OSRM's public demo server gives drive times for many listings at once (its "table" service,
//     up to 100 points per request). Times assume no traffic.
// Results are saved in the commutes table, so each listing/point pair is only looked up once.
import "server-only";
import { db } from "@/lib/supabase";

const USER_AGENT = "ApartmentFinder/0.1 (student class project)";
const OSRM_URL = "https://router.project-osrm.org/table/v1/driving/";
const MAX_POINTS_PER_REQUEST = 100; // the OSRM demo server's limit
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// "Thanksgiving Point, Lehi" → { lat, lng, city, displayName }, or null if nothing matched
export async function geocode(address) {
  const url = new URL("https://nominatim.openstreetmap.org/search");
  url.search = new URLSearchParams({ format: "jsonv2", limit: "1", countrycodes: "us", addressdetails: "1", q: address });
  const res = await fetch(url, { headers: { "User-Agent": USER_AGENT } });
  if (!res.ok) throw new Error(`Address lookup failed (HTTP ${res.status})`);
  const [hit] = await res.json();
  if (!hit) return null;
  const a = hit.address ?? {};
  return {
    lat: Number(hit.lat),
    lng: Number(hit.lon),
    city: a.city ?? a.town ?? a.village ?? a.hamlet ?? null,
    displayName: hit.display_name,
  };
}

// Nominatim allows one request a second; use between lookups in a row
export const geocodePause = () => sleep(1100);

// Drive minutes from each listing to one point: Map(listing id → minutes). Unroutable pairs are left out.
async function driveMinutes(listings, point) {
  const minutes = new Map();
  const chunkSize = MAX_POINTS_PER_REQUEST - 1; // the point itself takes one slot
  for (let i = 0; i < listings.length; i += chunkSize) {
    if (i > 0) await sleep(1100); // be polite to the shared demo server
    const chunk = listings.slice(i, i + chunkSize);
    // OSRM wants "lng,lat" pairs; the point goes last
    const coords = [...chunk, point].map((p) => `${p.lng},${p.lat}`).join(";");
    const sources = chunk.map((_, j) => j).join(";");
    const res = await fetch(
      `${OSRM_URL}${coords}?sources=${sources}&destinations=${chunk.length}&annotations=duration`,
      { headers: { "User-Agent": USER_AGENT } }
    );
    const body = await res.json().catch(() => ({}));
    if (!res.ok || body.code !== "Ok") throw new Error(`Drive time lookup failed: ${body.message ?? res.status}`);
    chunk.forEach((l, j) => {
      const seconds = body.durations[j]?.[0];
      if (seconds != null) minutes.set(l.id, Math.round(seconds / 60));
    });
  }
  return minutes;
}

// Looks up and saves every missing listing/point drive time. Returns the new rows
// ({listing_id, destination_id, minutes}) so callers can use them without re-reading the table.
// `listings` need id, lat, lng; `points` need id, lat, lng; `known` is a Set of "listingId|pointId".
export async function fillMissingCommutes(listings, points, known = new Set()) {
  const added = [];
  for (const point of points) {
    if (point.lat == null || point.lng == null) continue;
    const missing = listings.filter((l) => l.lat != null && l.lng != null && !known.has(`${l.id}|${point.id}`));
    if (!missing.length) continue;
    const minutes = await driveMinutes(missing, point);
    const rows = [...minutes].map(([listing_id, m]) => ({ listing_id, destination_id: point.id, minutes: m }));
    for (let i = 0; i < rows.length; i += 500) {
      const { error } = await db().from("commutes").upsert(rows.slice(i, i + 500));
      if (error) throw new Error(`Saving drive times failed: ${error.message}`);
    }
    added.push(...rows);
  }
  return added;
}
