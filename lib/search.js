// What a search can ask for, and how to describe a saved search in plain words.
// Used by the survey, the previous-searches list, the summary page, and the results page.
// No server-only imports here, so client components can use the option lists too.

// A name for a search you didn't name: where you're going and when, e.g. "Near Work (Lehi) · Dec 5"
export function autoSearchName(points, months, date) {
  const day = new Date(date).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/Denver" });
  const named = (points ?? []).filter((p) => p.label);
  let where;
  if (named.length === 1) where = `Near ${named[0].label}${named[0].city ? ` (${named[0].city})` : ""}`;
  else if (named.length > 1) where = `Near ${named.slice(0, 2).map((p) => p.label).join(" & ")}${named.length > 2 ? ` +${named.length - 2}` : ""}`;
  else where = `${months ?? "?"}-month stay`;
  return `${where} · ${day}`;
}

export const AMENITY_OPTIONS = [
  ["in_unit_laundry", "In-unit washer/dryer"],
  ["parking", "Parking"],
  ["garage", "Garage"],
  ["air_conditioning", "Air conditioning"],
  ["dishwasher", "Dishwasher"],
  ["gym", "Gym"],
  ["pool", "Pool"],
  ["hot_tub", "Hot tub"],
  ["balcony_patio", "Balcony or patio"],
];
export const amenityLabel = Object.fromEntries(AMENITY_OPTIONS);

// Utah County cities we have listings for (same list the Rentler crawler uses)
export const CITY_OPTIONS = [
  "American Fork", "Alpine", "Cedar Hills", "Eagle Mountain", "Highland", "Lehi", "Lindon", "Mapleton",
  "Orem", "Payson", "Pleasant Grove", "Provo", "Salem", "Saratoga Springs", "Spanish Fork", "Springville",
  "Vineyard",
];

export const FURNISHED_OPTIONS = [
  ["any", "Don't care"],
  ["furnished", "Furnished"],
  ["unfurnished", "Unfurnished"],
];

export const DEFAULT_MONTHS = 4;

const money = (n) => `$${Math.round(Number(n)).toLocaleString()}`;
const num = (n) => (n == null ? null : Number(n));

// A searches row → the criteria the feed filters by (null / empty = don't filter)
export function criteriaFrom(search) {
  return {
    months: search.stay_months ?? DEFAULT_MONTHS,
    moveIn: search.start_date ?? null,
    minPrice: num(search.min_price),
    maxPrice: num(search.max_price),
    bedsMin: num(search.beds_min),
    bedsMax: num(search.beds_max),
    bathsMin: num(search.baths_min),
    bathsMax: num(search.baths_max),
    maxCommute: search.max_commute_minutes ?? null,
    furnished: search.furnished ?? "any",
    needsPets: Boolean(search.needs_pets),
    cities: search.cities ?? [],
    mustHaves: search.must_haves ?? [],
  };
}

function range(min, max, unit) {
  if (min == null && max == null) return null;
  if (min != null && max != null) return min === max ? `${min} ${unit}` : `${min}–${max} ${unit}`;
  return min != null ? `${min}+ ${unit}` : `up to ${max} ${unit}`;
}

// "Near Lehi & Provo", "Orem, Vineyard", or "Anywhere in Utah County"
export function searchArea(search, points = []) {
  if (search.cities?.length) {
    return search.cities.length > 3 ? `${search.cities.slice(0, 3).join(", ")} +${search.cities.length - 3} more` : search.cities.join(", ");
  }
  const pointCities = [...new Set(points.map((p) => p.city).filter(Boolean))];
  if (pointCities.length) return `Near ${pointCities.join(" & ")}`;
  if (points.length) return `Near ${points.map((p) => p.label).join(" & ")}`;
  return "Anywhere in Utah County";
}

// Every criterion as [label, value] rows; "Don't care" for anything left open
export function describeCriteria(search, points = []) {
  const c = criteriaFrom(search);
  const dontCare = "Don't care";
  const price =
    c.minPrice == null && c.maxPrice == null
      ? dontCare
      : c.minPrice != null && c.maxPrice != null
        ? `${money(c.minPrice)} – ${money(c.maxPrice)} / mo`
        : c.minPrice != null
          ? `${money(c.minPrice)}+ / mo`
          : `Up to ${money(c.maxPrice)} / mo`;
  return [
    ["Stay length", `${c.months} month${c.months === 1 ? "" : "s"}`],
    ["Move-in date", c.moveIn ? new Date(`${c.moveIn}T12:00:00`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" }) : "Not sure yet"],
    ["Commute points", points.length ? points.map((p) => p.label).join(", ") : "None"],
    ["Max commute", c.maxCommute ? `${c.maxCommute} min (longest drive)` : dontCare],
    ["Rent", price],
    ["Bedrooms", range(c.bedsMin, c.bedsMax, "bd") ?? dontCare],
    ["Bathrooms", range(c.bathsMin, c.bathsMax, "ba") ?? dontCare],
    ["Pets", c.needsPets ? "Must allow pets" : dontCare],
    ["Furnished", c.furnished === "any" ? dontCare : c.furnished === "furnished" ? "Furnished" : "Unfurnished"],
    ["Nice-to-haves", c.mustHaves.length ? c.mustHaves.map((k) => amenityLabel[k] ?? k).join(", ") : "None picked"],
    ["Cities", c.cities.length ? c.cities.join(", ") : "Anywhere in Utah County"],
  ];
}

// "today", "yesterday", "3 days ago"
export function timeAgo(iso) {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 30) return `${days} days ago`;
  const months = Math.floor(days / 30);
  return `${months} month${months === 1 ? "" : "s"} ago`;
}
