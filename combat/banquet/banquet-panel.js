"use strict";
// Chef W5: the guest's prompt at the Chef's table (CHEF.md section 3b, R-20261121-34). Its own file (CONVENTIONS C10): ui.js draws
// it in the command panel while the engine's decider reads kind "banquet" for the player's unit.
//
//   html(s, opts)        the two buttons, for the command panel (pure; tests read it without a browser). opts: { esc }
//   detail(s, opts)      what each choice does, for the detail panel beside it
//   wire(el, s, act)     bind its two buttons: act({ type: "banquetChoose", actor, choice })
//
// Every number is read from banquet.js RULES and from the two units, and the meal is described as serve() will do it now: a host
// who has eaten his share heals nothing, and nobody heals past their maximum.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./banquet.js"));
  else root.ConceptCombatBanquetPanel = factory(root.ConceptCombatBanquet);
})(typeof self !== "undefined" ? self : this, function (B) {
  const ESC = (v) => String(v ?? "").replace(/[&<>\x22\x27]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\x22": "&quot;", "\x27": "&#39;" }[c]));
  function seat(s, opts) {
    const id = s && B.chooser(s); if (!id) return null;
    const esc = opts.esc || ESC, host = s.actors[s.film.hostId];
    return { guest: s.actors[id], host, name: esc(host ? host.name : "The host"), you: esc(s.actors[id].name) };
  }
  function html(s, opts = {}) {
    const at = seat(s, opts); if (!at) return "";
    return `<div class="cc-title">🍽 The Chef's table</div><div class="cc-muted">${at.name} has set a place for ${at.you}. Choose one.</div>
      <button type="button" class="cc-item" data-banquet-choice="accept"><span><b>Accept the meal</b><br><small>Eat in peace, take no turn here.</small></span></button>
      <button type="button" class="cc-item" data-banquet-choice="reject"><span><b>Reject hospitality</b><br><small>Fight at the table.</small></span></button>`;
  }
  function detail(s, opts = {}) {
    const at = seat(s, opts); if (!at) return "";
    const R = B.RULES, { guest, host, name } = at;
    const meal = (u) => { const m = B.mealFor(u); return `${m.lf} LF${u.maxPF != null ? ` and ${m.pf} ΦF` : ""}`; };
    return `<div class="cc-title">A place at the table</div><p class="cc-muted">The battle waits one round. Nobody here can guard, ward, dodge, react or leave.</p>
      <p data-banquet-terms="accept"><b>Accept:</b> you recover ${meal(guest)}. ${B.hostEats(s) ? `${name} recovers ${meal(host)}.` : `${name} serves but does not eat.`} You study each other ${R.mealStudies} times for free. You and the host's side cannot harm each other this round; bleeding and infection wait. Zero-potency effects, throws and other effects already running still reach across.</p>
      <p data-banquet-terms="reject"><b>Reject:</b> you and the host's side may attack each other. ${name} acts first; you take one turn. Then for ${R.rejectRounds} rounds the host's stations sharpen no Strike, free preparation is off and Welcome is closed.</p>`;
  }
  function wire(el, s, act) {
    const id = s && B.chooser(s); if (!id || !el) return;
    el.querySelectorAll("button[data-banquet-choice]").forEach((b) => { b.onclick = () => act({ type: "banquetChoose", actor: id, choice: b.dataset.banquetChoice }); });
  }
  return { html, detail, wire };
});
