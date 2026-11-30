// City from a typed street address, e.g. "1080 North State Street, Orem, UT 84057" → "Orem".
// Craigslist's own city field comes from the area the poster picked (or the nearest place on the map),
// which is often a neighboring town, so the typed address is more reliable when it has a city.
// Returns null when the address has no usable city.
export function cityFromAddress(address) {
  const m = String(address ?? "").match(/(?:^|,)\s*([A-Za-z .'-]+?)\s*,\s*(?:UT|Utah)\b/i);
  const city = m?.[1]?.trim();
  if (!city || /county|utah/i.test(city) || /\d/.test(city)) return null;
  // "spanish fork" → "Spanish Fork"
  return city.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());
}
