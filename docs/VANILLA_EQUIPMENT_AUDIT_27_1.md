# Vanilla equipment audit for 27.1

The stock decoded SDK ItemInfo export contains 10,138 IDs. The audit compared every ID with the Toolkit catalog and checked actual placement against 24,314 on-field loadouts from two unmodded dynasty saves, LSU preseason and Week 0. Both input hashes were unchanged.

All 458 distinct equipped IDs appeared in ItemInfo. White, Black, and Team Color waist playcall bands appeared 250 times, all in Waist Gear. The Toolkit previously filed the same IDs under the retired GameDay Gear source. Their stock versions are now selectable with no mods installed. Archived GameDay-only variants remain outside the stock catalog.

The audit found no additional unclassified wearable ID in these saves. Native non-picker rows included empty gear placeholders, body-type entries, handwarmer placement, and shoe-color overrides. Adidas Adizero 11 Black appears on some stock player records. Previous in-game picker checks found that model absent from the base picker, so its availability stays unchanged.

The audit flags 164 additional gear-like SDK IDs without independent placement or visibility evidence. Examples include Above Knee Socks, three Under Armour Spotlight styles, and facemask, tattoo, and wardrobe entries. ItemInfo gives display labels for these rows but does not establish whether the current base-game equipment menu exposes them. The audit leaves them out of the vanilla picker until there is in-game evidence for them.

Run `node scripts/audit-vanilla-equipment.mjs <decoded-export.json> <stock-save> [stock-save ...]` to regenerate the per-ID breakdown. The decoded export uses a `catalog-stock.ebx` entry containing its SHA-256 and ID-to-label map.
