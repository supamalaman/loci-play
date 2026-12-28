"use strict";
// The Mind Palace visit, slice MP1 (codex-mind-palace-visit-spec, MP1): who lives here, where they stand, what they say.
// Pure session logic (no DOM, no account writes): the roster is rebuilt from the canonical account on every entry, visit
// position is session-only, and topics change nothing (spec: no XP, resources, pacts or form changes from talking).
// palace-ui.js mounts this on town/town.js. MP2 adds housed tenants through the same scene.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./palace-data.js"));
  else root.ConceptCombatPalace = factory(root.ConceptCombatPalaceData);
})(typeof self !== "undefined" ? self : this, function (PD) {
  const titleCase = (s) => String(s || "").split("-").map((w) => w ? w[0].toUpperCase() + w.slice(1) : w).join(" ");

  // The sprite key whose idle.png draws the figure (spec G03: trueForm.sprite, else native sprite or id).
  const spriteKey = (id, s) => (s.trueForm && s.trueForm.sprite) || s.sprite || id;
  const idlePath = (key) => `combat/sprites/${key}/idle.png`;

  // Eligible summoning residents: unlocked catalog entries plus passed tandems (spec: a pact alone, a trial loan, a
  // borrowed test actor, or a combat-only foe never creates residence).
  function roster(account, SD, tandems) {
    const unlocked = (account && account.unlocked) || [];
    const out = [];
    for (const [id, s] of Object.entries(SD.summons || {})) {
      if (!unlocked.includes(id)) continue;
      const tandem = s.tandem && (tandems || []).includes(id);
      if (!s.room && !tandem) { out.push(make(id, s, "overflow", null)); continue; }
      if (!s.room && tandem) { out.push(make(id, s, "mosaic", null)); continue; }
      out.push(make(id, s, null, s.room));
    }
    return out;
  }

  function make(id, s, forceWing, room) {
    const tf = s.trueForm || null;
    return {
      id, kind: s.tandem ? "tandem" : "summon",
      name: (tf && tf.name) || s.name || id,
      wing: forceWing || null, room: room || null,
      sprite: spriteKey(id, s),
      attitude: s.attitude || null,
      entry: s,
    };
  }

  // Tenancy remains the authority for eligibility and the active slot. Presentation is per tenant, not a combat actor.
  const TENANT_FORMS = { aziza: { name: "Aziza", astral: "aziza", summoned: "aziza-tenant" } };
  function tenants(account, tenancy) {
    if (!tenancy) return [];
    const main = tenancy.mainTenant(account);
    const catalog = tenancy.catalogIds();
    return tenancy.housed(account).map((id) => {
      const form = TENANT_FORMS[id] || { name: titleCase(id), astral: id, summoned: id };
      const coherence = account.exiles[id].coherence;
      return { id: `tenant:${id}`, tenantId: id, kind: "tenant", name: form.name, wing: "tenant", room: "tenant room",
        sprite: form.astral, summonedSprite: form.summoned, tracker: tenancy.trackerLine(coherence), main: id === main, slot: catalog.indexOf(id) };
    });
  }

  // Fixed slot per resident: room order within council/living wings, first free slot in single-slot wings, overflow by id.
  function place(residents) {
    const used = new Set();
    const tenantSlot = (i) => {
      if (i < PD.WINGS.tenant.slots.length) return PD.WINGS.tenant.slots[i].slice();
      const n = i - PD.WINGS.tenant.slots.length, side = Math.floor(Math.sqrt(n)), offset = n - side * side;
      const x = offset <= side ? offset : side, y = offset <= side ? side : 2 * side - offset;
      return [18.5 + 3 * x, 2.5 + 3 * y];
    };
    const take = (wing) => {
      const slots = PD.WINGS[wing].slots;
      for (let i = 0; i < slots.length; i++) if (!used.has(wing + ":" + i)) { used.add(wing + ":" + i); return slots[i].slice(); }
      return null;
    };
    const byRoom = {};
    for (const r of residents) {
      const wing = r.wing || PD.ROOM_WING[r.room] || "overflow";
      r.wing = wing;
      if (wing === "tenant" && r.slot >= 0) { r.at = tenantSlot(r.slot); continue; }
      if (wing === "council" || wing === "living") {
        // Stable per room: the slot follows the room's place in the wing order, never the roster (spec: stable positions).
        const order = PD.ROOM_ORDER.filter((room) => PD.ROOM_WING[room] === wing);
        const idx = order.indexOf(r.room);
        const slots = PD.WINGS[wing].slots;
        const key = wing + ":" + idx;
        if (idx >= 0 && idx < slots.length && !used.has(key)) { used.add(key); r.at = slots[idx].slice(); continue; }
      }
      if (wing !== "council" && wing !== "living") {
        const at = take(wing);
        if (at) { r.at = at; continue; }
      }
      byRoom.overflow = byRoom.overflow || [];
      byRoom.overflow.push(r);
    }
    for (const r of (byRoom.overflow || []).sort((a, b) => (a.id < b.id ? -1 : 1))) r.at = take("overflow");
    return residents;
  }

  // Topics for one resident. Room: the authored line, else identity fallback. Know: data-driven explainer variants
  // (true-form traits, technique, tandem rule/price/fragments); the visit index picks deterministically per visit.
  function topicsFor(r, visitIndex) {
    const label = (id) => (PD.TOPICS.find((t) => t.id === id) || {}).label || id;
    const room = PD.ROOM_LINES[r.id] || `${r.name} keeps the ${titleCase(r.room || r.wing)}.`;
    const variants = knowVariants(r);
    return [
      { id: "room", label: label("room"), lines: [room] },
      { id: "know", label: label("know"), lines: [variants[visitIndex % variants.length]] },
    ];
  }

  // As tall as the battle map draws them, in the form they show here (R-20261227-22). scaleOf is ui/sprites.js mapScale.
  const STAND = 96;   // an ordinary fighter, in the town's pixels
  function heightOf(r, scaleOf) {
    const e = r.entry || {}, size = (e.trueForm && e.trueForm.size) || e.size;
    return STAND * (scaleOf ? scaleOf(r.sprite, size) : 1);
  }

  // Which way the figure turns when greeted: toward the walker's side (sprites face right natively).
  function faceLeft(npcAt, playerPos) {
    return playerPos[0] < npcAt[0];
  }

  function knowVariants(r) {
    if (r.kind === "tenant") return [`${r.tracker}. ${r.main ? "I am your main tenant for battle." : "I live here in the Palace."}`];
    const s = r.entry || {}, tf = s.trueForm || {}, out = [];
    for (const t of tf.traits || []) if (t && t.name) out.push(`${t.name}: ${t.text || "no account yet"}.`);
    if (tf.technique && tf.technique.name) out.push(`${tf.technique.name}: ${tf.technique.text || "no account yet"}.`);
    if (s.tandem) {
      if (s.tandem.rule) out.push(s.tandem.rule);
      if (s.tandem.price) out.push(typeof s.tandem.price === "string" ? s.tandem.price : JSON.stringify(s.tandem.price));
      for (const f of s.tandem.fragments || []) out.push(f);
    }
    if (!out.length) out.push(`${r.name} has no counsel written down yet.`);
    return out;
  }

  // Empty wings stay walkable with a sign (spec). A sign is a town NPC with lines and no resident: the UI's
  // onTalk returns false for it and town lines talk shows the line.
  function signsFor(residents) {
    const lived = new Set(residents.filter((r) => r.at).map((r) => r.wing));
    const out = [];
    for (const wing of Object.keys(PD.WINGS)) {
      if (wing === "overflow" || lived.has(wing)) continue;
      const at = PD.WINGS[wing].slots[0];
      if (!at) continue;
      out.push({ id: "sign-" + wing, name: "Quiet Sign", sprite: "objects/cairn", at: at.slice(), lines: ["No one lives here yet."] });
    }
    return out;
  }

  // Asset state for tests and the UI: does this resident's idle exist on disk (exists: key -> bool).
  function assetState(r, exists) {
    const ok = exists(idlePath(r.sprite));
    return ok ? { state: "ok", path: idlePath(r.sprite) } : { state: "missing", path: null, reason: `no idle for ${r.name} (${r.sprite})` };
  }

  return { roster, tenants, place, topicsFor, knowVariants, signsFor, faceLeft, heightOf, idlePath, assetState, titleCase };
});
