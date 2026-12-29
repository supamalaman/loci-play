"use strict";
// What of the lore page an account has, and what it has read (gemini-thinning-lore-spec TL1; R-20261228-82).
//   account.lore = { unlocked: [id], read: [id] }
// The free entries are never stored under unlocked: everybody has them, so one added later reaches every old save. They count as unread
// until the page is opened, which is how a player from before this page finds out it exists.
//   entries(account)                       → the entries this account may read, in the page's order
//   unlock(account, id, { testBattle })    → { account, added }: one entry, for a scene that names it (the "lore drop")
//   happened(account, event, { testBattle }) → { account, added: [entry] }: everything lore-data.js ties to that event
//   fromBattle(state, content)             → the events a finished battle raises: mastery, myth, parley
//   unread(account), unreadCount(account), markRead(account), normalize(saved)
// Pure: each takes an account and returns a new one, or the same one when nothing changed. A test battle unlocks nothing: whoever
// calls from ui.js (TL2 is the first) has to pass testBattle: testBattle().
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./lore-data.js"));
  else root.ConceptCombatLore = factory(root.ConceptCombatLoreData);
})(typeof self !== "undefined" ? self : this, function (Data) {
  const ids = (v) => [...new Set((Array.isArray(v) ? v : []).filter((x) => typeof x === "string" && x))];
  // An old save has no lore; a damaged one keeps what is sound. An id this version doesn't know is kept, so opening a newer save here loses nothing.
  function normalize(saved) {
    const s = saved && typeof saved === "object" && !Array.isArray(saved) ? saved : {};
    return { unlocked: ids(s.unlocked), read: ids(s.read) };
  }
  const of = (account) => normalize(account?.lore);
  function entries(account) { const have = of(account).unlocked; return Data.ENTRIES.filter((e) => e.free || have.includes(e.id)); }
  function add(account, list) {
    const lore = of(account), fresh = list.filter((e) => !e.free && !lore.unlocked.includes(e.id));
    return { account: fresh.length ? { ...account, lore: { ...lore, unlocked: [...lore.unlocked, ...fresh.map((e) => e.id)] } } : account, fresh };
  }
  function unlock(account, id, { testBattle = false } = {}) {
    const r = add(account, testBattle ? [] : Data.ENTRIES.filter((e) => e.id === id)); return { account: r.account, added: r.fresh.length > 0 };
  }
  function happened(account, event, { testBattle = false } = {}) {
    const r = add(account, testBattle ? [] : Data.ENTRIES.filter((e) => e.on === event)); return { account: r.account, added: r.fresh };
  }
  function unread(account) { const read = of(account).read; return entries(account).filter((e) => !read.includes(e.id)); }
  const unreadCount = (account) => unread(account).length;
  // mastery: you won, and an ultimate of yours went off. No concept is ever marked mastered, and an ultimate is one held until it answers.
  // myth: a foe of a crew of myth, or one the game itself calls mythic (the Monkey King, Bastet), who was really there. parley: a foe you or somebody on your side talked down.
  function fromBattle(state, { characters = {}, abilities = {}, rules = {} } = {}) {
    const you = state?.actors?.player, foes = Object.values(state?.actors || {}).filter((u) => you && u.side !== you.side && !u.notArrived), of = (u) => characters[u.character] || {}, out = [];
    if (state?.outcome?.winner === you?.side && (state.log || []).some((e) => e.kind === "act" && e.actor === "player" && !e.fizzled && abilities[e.ability]?.tier === "ultimate")) out.push("mastery");
    if (foes.some((u) => Data.MYTH_CREWS.includes(of(u).subfaction) || rules.soul?.byCharacter?.[u.character] === "mythic")) out.push("myth");
    if (foes.some((u) => u.persuaded && (u.persuaded.with === "player" || state.actors[u.persuaded.with]?.side === you.side))) out.push("parley");
    return out;
  }
  function markRead(account) {
    if (!unreadCount(account)) return account;
    const lore = of(account); return { ...account, lore: { ...lore, read: ids([...lore.read, ...entries(account).map((e) => e.id)]) } };
  }
  return { normalize, entries, unlock, happened, fromBattle, unread, unreadCount, markRead };
});
