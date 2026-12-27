"use strict";
// Morton's Fork, answered by the player (Formal Rabbit FR3). ui.js mounts it in the command panel and beside it while the
// battle waits for a horn; the Forum's menu reads label() too, so both say the same words and the same prices.
//
//   html(s, horns, opts)     the two buttons. horns: E.responseOptions(s). opts: { esc }
//   detail(s, opts)          what each horn costs, in full, for the horns html() just drew
//   wire(el, s, act)         bind the buttons: act({ type: "respond", actor, response })
//   label(horn)              one horn in a few words
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ConceptCombatHornPanel = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const ESC = (v) => String(v ?? "").replace(/[&<>\x22\x27]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\x22": "&quot;", "\x27": "&#39;" }[c]));
  const label = (h) => (h.kind === "payHorn" ? `Pay ${h.pf} ΦF` : `End ${h.name || "a hidden benefit"}`);
  const chooser = (s) => s.actors[s.pending.inst.target];
  let shown = [];   // what html() last drew: the command panel is drawn before the detail panel, which shows the same horns
  function html(s, horns, { esc = ESC } = {}) {
    shown = horns;
    const by = s.actors[s.pending.attacker], me = chooser(s);
    const after = (h) => (h.kind === "payHorn" ? `${me.pf} → ${me.pf - h.pf} ΦF left` : `Keep your ${me.pf} ΦF`);
    return `<div class="cc-horns" data-horns><div class="cc-title cc-alarm">${esc(s.pending.inst.name)}</div>
      <div class="cc-muted">${esc(by ? by.name : "Someone")} leaves you two ways out. Take one. It costs no reaction.</div>
      ${horns.map((h) => `<button type="button" class="cc-item" data-horn="${esc(h.kind)}"><span>${esc(label(h))}<br><small class="cc-muted">${esc(after(h))}</small></span></button>`).join("")}</div>`;
  }
  function detail(s, { esc = ESC } = {}) {
    const end = shown.find((h) => h.kind === "endHorn");
    return `<div class="cc-title">${esc(s.pending.inst.name)}</div><p>Both doors charge admission: you lose one thing or the other.</p>
      ${end ? `<div class="cc-muted">${end.name ? `<b>${esc(end.name)}</b>${end.text ? `: ${esc(end.text)}` : ""}` : "A benefit you haven't found yet."} It ends now if you choose it.</div>` : ""}`;
  }
  function wire(el, s, act) {
    el.querySelectorAll("button[data-horn]").forEach((b) => { b.onclick = () => act({ type: "respond", actor: s.pending.inst.target, response: b.dataset.horn }); });
  }
  return { html, detail, wire, label };
});
