"use strict";
// Command search and the quick bar (Mala, 2026-10-26; docs/command-menu.md). Pure: ui.js builds the index of every
// command (label, path, help, off) and asks this module to rank a query against it and to toggle pins. It also says where each
// technique comes from (Mala, R-20261219-34): sourcesOf reads one fighter, SOURCES holds each source's header and title word.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ConceptCombatCommandSearch = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const PINS_MAX = 6;
  const norm = (t) => String(t || "").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9ʻ' ]+/g, " ").replace(/\s+/g, " ").trim();
  const words = (t) => norm(t).split(" ").filter(Boolean);

  // How well `query` names `entry` ({ label, path, help }); 0 = no match. Every query word must land somewhere.
  // A label that starts with the query beats a label word that starts with a query word, which beats a substring,
  // which beats a hit in the path (its drawer), which beats a hit in the help text. Shorter labels win ties.
  function score(query, entry) {
    const q = norm(query); if (!q) return 0;
    const label = norm(entry.label), lw = words(entry.label), path = norm(entry.path), help = norm(entry.help);
    let total = label.startsWith(q) ? 100 : 0;
    for (const w of words(query)) {
      const s = lw.some((x) => x.startsWith(w)) ? 60 : label.includes(w) ? 40 : path.includes(w) ? 20 : help.includes(w) ? 10 : 0;
      if (!s) return 0;
      total += s;
    }
    return total - Math.min(20, label.length / 4);
  }
  // Ranked results: usable first, then by score. Never more than `limit`.
  function search(entries, query, limit = 12) {
    return entries.map((e) => ({ e, s: score(query, e) })).filter((r) => r.s > 0)
      .sort((a, b) => Number(!!a.e.off) - Number(!!b.e.off) || b.s - a.s).slice(0, limit).map((r) => r.e);
  }
  // A lent move changes menu while a Jinki lends it, so a pin saved in one of these two menus also finds it in the other (TS2).
  // The stored pin is never rewritten.
  function twinKey(key) { const m = /^(tech|jinkiTech)\|(.+)$/s.exec(String(key || "")); return m ? `${m[1] === "tech" ? "jinkiTech" : "tech"}|${m[2]}` : null; }
  const findPinned = (entries, key) => entries.find((e) => e.key === key) || entries.find((e) => e.key === twinKey(key)) || null;
  const pinnedAs = (pins, key) => { const list = Array.isArray(pins) ? pins : [], twin = twinKey(key); return list.includes(key) ? key : twin && list.includes(twin) ? twin : null; };
  // Pin or unpin `key`. Pins keep their order and never move by themselves; a full bar refuses a new pin.
  function togglePin(pins, key, max = PINS_MAX) {
    const list = Array.isArray(pins) ? pins.slice() : [];
    const at = list.indexOf(pinnedAs(list, key));
    if (at >= 0) { list.splice(at, 1); return { pins: list, pinned: false }; }
    if (list.length >= max) return { pins: list, pinned: false, error: `The quick bar holds ${max}: unpin one first.` };
    list.push(key); return { pins: list, pinned: true };
  }
  // Where a technique comes from: source → its place among the headers (between the concepts, 1 and 2, and Ultimates, 3), its header, and
  // its word in the detail title. A form goes by its own name. "concept" is not here: those rows keep their concept's header.
  const SOURCES = {
    learned: { rank: 2.1, header: "Learned", word: "learned" }, copied: { rank: 2.2, header: "Copied", word: "copied" }, scribed: { rank: 2.3, header: "Scribed", word: "scribed" },
    form: { rank: 2.4, header: "Form", word: "form" }, fruit: { rank: 2.5, header: "Sinkerfruit", word: "Sinkerfruit" }, tenant: { rank: 2.6, header: "Lent Power", word: "lent power" },
    offered: { rank: 2.7, header: "Offered", word: "offered" }, drawn: { rank: 2.8, header: "Drawn Line", word: "drawn line" }, jinki: { rank: 2.9, header: "Jinki", word: "Jinki soul" },
  };
  // How a technique on the `learned` list got there (unit.learnedBy, written by whatever taught it). No mark: a class button, or a move the
  // character is written with, so it stays under its own concept.
  const TAUGHT = { watched: "copied", memory: "learned", granted: "learned" };
  // Two offers a fighter holds only while somebody's offer stands (class-runtime.js available), though they sit with the class's own buttons.
  const OFFERS = ["acceptTerms", "takeUpTheCraft"];
  // sourcesOf(E, C, unit) → (ability id) → "concept" or a key of SOURCES. It asks the engine about copies of the fighter with every borrowed
  // source emptied, then puts one back at a time. It changes nothing. Jinki is last: the engine lends a soul's art free only when nothing
  // else gives the move (conditions.js soulArtPrice).
  function sourcesOf(E, C, a) {
    const ids = (over) => { const u = { ...a, ...over }; return new Set(E.abilitiesOf({ actors: { [u.id]: u } }, u.id)); };
    const bare = { learned: [], stateOffers: [], form: null, fruit: null, tenant: null, status: { ...(a.status || {}), verse: null }, passives: { ...(a.passives || {}), soulArtIds: [] } };
    const own = ids(bare), plus = (k) => (a[k] ? ids({ ...bare, [k]: a[k] }) : new Set()), form = plus("form"), fruit = plus("fruit"), tenant = plus("tenant");
    const has = (list, id) => (list || []).includes(id);
    return (id) => OFFERS.includes(id) ? "offered" : own.has(id) ? "concept" : form.has(id) ? "form" : fruit.has(id) ? "fruit" : tenant.has(id) ? "tenant"
      : has(a.learned, id) ? (C.abilities[id]?.scribed ? "scribed" : a.copied === id ? "copied" : has(a.study?.learned, id) ? "learned" : TAUGHT[a.learnedBy?.[id]] || "concept")
      : has(a.stateOffers, id) ? "offered" : a.status?.verse?.id === id ? "drawn" : has(a.passives?.soulArtIds, id) || has(a.passives?.instrumentArtIds, id) ? "jinki" : "concept";
  }
  // Which rows of availableAbilities sit in the Jinki menu: the moves this fighter has only because a soul or an instrument lends them.
  // A contract keeps its place at the top of Techniques.
  function lentByJinki(E, C, a) {
    if (!a?.passives?.soulArtIds?.length && !a?.passives?.instrumentArtIds?.length) return () => false;
    const from = sourcesOf(E, C, a); return (row) => !row.contract && from(row.id) === "jinki";
  }
  // [rank, header] for a borrowed technique, or null for one of the fighter's own.
  const sourceHeader = (source, a) => (SOURCES[source] ? [SOURCES[source].rank, (source === "form" && a?.form?.name) || SOURCES[source].header] : null);
  // The word after the concept in the detail title. `owner` is the row's own "primary" or "secondary", null outside the pair.
  function sourceWord(source, a, id, owner) {
    if (!SOURCES[source]) return owner || "own kit";
    if (source === "form" && a?.form?.name) return a.form.name;
    return source === "jinki" && !(a?.passives?.soulArtIds || []).includes(id) ? "instrument" : SOURCES[source].word;
  }
  return { PINS_MAX, norm, score, search, togglePin, findPinned, pinnedAs, lentByJinki, SOURCES, sourcesOf, sourceHeader, sourceWord };
});
