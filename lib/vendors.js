// Finding the vendor row for a name, so "Horizon Management LLC", "horizon management" and
// "The Horizon Management" all land on one vendor. Used by the enrich step, the landlord backfill
// script, and the "Record short-term terms" form. Takes a Supabase client so scripts and server
// code can both use it (no server-only import here).

// "The Village at South Campus Apartments" and "Village at South Campus" → "village at south campus"
export const vendorKey = (name) =>
  String(name ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9& ]+/g, " ")
    .replace(/^the\s+/, "")
    .replace(
      /(\s+(apartments?|apts|townhomes?|townhouses?|homes|community|communities|residential|properties|property management|llc|inc))+\s*$/,
      ""
    )
    .replace(/\s+/g, " ")
    .trim();

// Returns findOrCreate(name) → vendor id (or null for a blank/meaningless name).
// Loads every vendor once; remembers new ones so a batch never creates the same vendor twice.
export function vendorMatcher(supabase) {
  let ids = null; // normalized name → Promise<id>

  async function load() {
    ids = new Map();
    const { data, error } = await supabase.from("vendors").select("id, name");
    if (error) throw new Error(`load vendors: ${error.message}`);
    for (const v of data) ids.set(vendorKey(v.name), Promise.resolve(v.id));
  }

  async function create(name) {
    let { data, error } = await supabase.from("vendors").insert({ name }).select("id").single();
    if (error?.code === "23505") {
      // Same name already exists with different capitalization
      const pattern = name.replace(/[\\%_]/g, (c) => `\\${c}`);
      ({ data, error } = await supabase.from("vendors").select("id").ilike("name", pattern).single());
    }
    if (error) throw new Error(`vendor insert: ${error.message}`);
    return data.id;
  }

  return async function findOrCreate(name) {
    const clean = String(name ?? "").replace(/\s+/g, " ").trim();
    const key = vendorKey(clean);
    if (!key) return null;
    if (!ids) await load();
    if (!ids.has(key)) ids.set(key, create(clean));
    return ids.get(key);
  };
}

// The "Listed by" name and phone the Rentler crawler puts in raw_text ("Listed by: Jane Smith")
export function listedBy(rawText) {
  const name = String(rawText ?? "").match(/^Listed by: (.+)$/m)?.[1]?.trim() || null;
  const phone = String(rawText ?? "").match(/^Contact phone: (.+)$/m)?.[1]?.trim() || null;
  return { name, phone };
}
