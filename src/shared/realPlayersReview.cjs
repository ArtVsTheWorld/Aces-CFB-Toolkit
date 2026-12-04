(function(root,factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./previewPages.cjs'));
  else root.ToolkitRealPlayerReview = factory(root.ToolkitPreviewPages);
})(typeof globalThis === 'undefined' ? this : globalThis, function(pages) {
  function filterRows(rows, {query='', action='', team='', sort=''} = {}) {
    const needle = query.trim().toLowerCase();
    const matching = rows.filter(row => {
      const type = row.action ?? (row.replaces ? 'replace' : 'unavailable');
      return (!action || (action === 'real-replace' ? row.replacementKind === 'real-player' : type === action)) && (!team || row.team === team) &&
        (!needle || [row.player, row.team, row.replaces, row.position, row.outgoingPosition].some(value => String(value ?? '').toLowerCase().includes(needle)));
    });
    if (sort === 'overall-asc' || sort === 'overall-desc') matching.sort((a,b)=>pages.compareOverall(a,b,sort));
    if (sort === 'name') matching.sort((a,b)=>a.player.localeCompare(b.player)||a.team.localeCompare(b.team));
    return matching;
  }

  function ratingScope(rows, chosen, byId) {
    const occupied = chosen && byId ? selectionBySlot(chosen,byId) : new Map();
    return rows.filter(row => row.available && row.action === 'ratings' && canSelect(row,occupied.get(row.slot))).map(row => row.id);
  }

  function selectionBySlot(chosen, byId) {
    const slots = new Map();
    for (const id of chosen) {
      const row = byId.get(id);
      if (row?.slot != null) slots.set(row.slot,row);
    }
    return slots;
  }

  function toggleRatings(chosen, ids, byId) {
    const occupied = byId ? selectionBySlot(chosen,byId) : new Map();
    const eligible = byId ? ids.filter(id => {
      const row = byId.get(id);
      return row && canSelect(row,occupied.get(row.slot));
    }) : ids;
    const clear = eligible.every(id => chosen.has(id));
    for (const id of eligible) {
      if (clear) chosen.delete(id);
      else {
        const row = byId?.get(id), owner = occupied.get(row?.slot);
        if (owner && owner.id !== id) continue;
        chosen.add(id);
        if (row?.slot != null) occupied.set(row.slot,row);
      }
    }
  }

  function recommendedAdditions(rows, chosen, byId) {
    const occupied = new Set([...chosen].map(id=>byId.get(id)?.slot));
    return rows.filter(row => {
      if (!row.available || row.replacementKind === 'real-player' || !row.recommended || row.action !== 'replace' || chosen.has(row.id) || occupied.has(row.slot)) return false;
      occupied.add(row.slot);
      return true;
    });
  }

  function eligibleAdditions(rows, chosen, byId) {
    const occupied = new Set([...chosen].map(id => byId.get(id)?.slot).filter(slot => slot != null));
    const ordered = rows.filter(row => row.available && row.replacementKind !== 'real-player' && !chosen.has(row.id)).sort((a,b) =>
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

  function canSelect(row, occupied) {
    return !occupied || occupied.id === row.id || row.replacementKind === 'real-player' && occupied.action === 'ratings';
  }

  function selectRow(chosen, byId, row, checked) {
    if (!checked) { chosen.delete(row.id); return; }
    const occupied = selectionBySlot(chosen, byId).get(row.slot);
    if (!canSelect(row, occupied)) return;
    if (occupied) chosen.delete(occupied.id);
    chosen.add(row.id);
  }

  return {filterRows,ratingScope,toggleRatings,recommendedAdditions,eligibleAdditions,selectedCounts,selectionBySlot,canSelect,selectRow};
});
