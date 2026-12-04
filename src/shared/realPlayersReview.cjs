(function(root,factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./previewPages.cjs'));
  else root.ToolkitRealPlayerReview = factory(root.ToolkitPreviewPages);
})(typeof globalThis === 'undefined' ? this : globalThis, function(pages) {
  function filterRows(rows, {query='', action='', team='', sort=''} = {}) {
    const needle = query.trim().toLowerCase();
    const matching = rows.filter(row => {
      const type = row.action ?? (row.replaces ? 'replace' : 'unavailable');
      return (!action || type === action) && (!team || row.team === team) &&
        (!needle || [row.player, row.team, row.replaces, row.position].some(value => String(value ?? '').toLowerCase().includes(needle)));
    });
    if (sort === 'overall-asc' || sort === 'overall-desc') matching.sort((a,b)=>pages.compareOverall(a,b,sort));
    if (sort === 'name') matching.sort((a,b)=>a.player.localeCompare(b.player)||a.team.localeCompare(b.team));
    return matching;
  }

  function ratingScope(rows) {
    return rows.filter(row => row.available && row.action === 'ratings').map(row => row.id);
  }

  function toggleRatings(chosen, ids) {
    const clear = ids.every(id => chosen.has(id));
    for (const id of ids) {
      if (clear) chosen.delete(id);
      else chosen.add(id);
    }
  }

  function recommendedAdditions(rows, chosen, byId) {
    const occupied = new Set([...chosen].map(id=>byId.get(id)?.slot));
    return rows.filter(row => {
      if (!row.available || !row.recommended || row.action !== 'replace' || chosen.has(row.id) || occupied.has(row.slot)) return false;
      occupied.add(row.slot);
      return true;
    });
  }

  function eligibleAdditions(rows, chosen, byId) {
    const occupied = new Set([...chosen].map(id => byId.get(id)?.slot).filter(slot => slot != null));
    const ordered = rows.filter(row => row.available && !chosen.has(row.id)).sort((a,b) =>
      Number(b.recommended === true) - Number(a.recommended === true) || pages.compareOverall(a,b,'overall-desc'));
    return ordered.filter(row => {
      if (row.slot == null) return true;
      if (occupied.has(row.slot)) return false;
      occupied.add(row.slot);
      return true;
    });
  }

  function selectedCounts(chosen, byId) {
    const counts = {replace:0,ratings:0,protect:0};
    for (const id of chosen) {
      const action = byId.get(id)?.action;
      if (Object.hasOwn(counts, action)) counts[action]++;
    }
    return counts;
  }

  return {filterRows,ratingScope,toggleRatings,recommendedAdditions,eligibleAdditions,selectedCounts};
});
