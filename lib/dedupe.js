// Hides repeat posts of the same unit. Some complexes post the same floor plan dozens of times with
// different titles; those copies crowd out everything else. Two active listings are copies when they
// share address, rent, beds, baths, and square feet. The oldest copy stays active; the rest
// get is_active = false (kept, not deleted, so the crawler still recognizes them and won't re-add them).
// Different rents at one address are treated as different units.
//
// Takes a Supabase client so the crawler and cleanup scripts can share it. Returns how many were hidden.
export async function hideDuplicateListings(supabase) {
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from("listings")
      .select("id, address, base_rent, beds, baths, sqft, first_seen_at")
      .eq("is_active", true)
      .is("created_by", null) // leave pasted listings alone (they're private to whoever pasted them)
      .not("address", "is", null)
      .order("first_seen_at")
      .range(from, from + 999);
    if (error) throw new Error(error.message);
    rows.push(...data);
    if (data.length < 1000) break;
  }

  const seen = new Set();
  const dupes = [];
  for (const l of rows) {
    const key = [l.address.toLowerCase().trim(), l.base_rent, l.beds, l.baths, l.sqft].join("|");
    if (seen.has(key)) dupes.push(l.id);
    else seen.add(key);
  }

  for (let i = 0; i < dupes.length; i += 100) {
    const { error } = await supabase.from("listings").update({ is_active: false }).in("id", dupes.slice(i, i + 100));
    if (error) throw new Error(error.message);
  }
  return dupes.length;
}
