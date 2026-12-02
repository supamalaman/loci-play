"use strict";
// RT1a: the Room is an entrance to the existing scenario and Trial runner.
// The shared rows read the same account and launch the same battle as the Tandem wing.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./tandem-trial.js"), require("./tandem-wing.js"));
  else root.ConceptCombatRoomOfTrials = factory(root.ConceptCombatTandemTrial, root.ConceptCombatTandemWing);
})(typeof self !== "undefined" ? self : this, function (Trial, Wing) {
  const title = "Room of Trials";

  // RT1b: the untamable chamber (spec section 8; R-20261127-19, R-20261127-21). Not a Trial id: no record, no grant.
  // Disheartened (R-20261128-04): falling or leaving after Begin sets account.disheartened for the next non-practice battle.
  const EMISSARY_SCENARIO = "theDivineEmissary";
  const REGEN_MUL = 0.9;
  const POPUP = "After failing the trial you feel down on yourself. Your ΦF recovery is hindered by 10% this battle.";
  const FAIL_LINE = "After failing the trial you feel down on yourself. Your ΦF recovery will be hindered by 10% in your next battle.";
  const isChamber = (s) => !!(s && s.divineAdapt);
  function emissaryHtml() {
    return `<section class="cc-hall-offer" data-trial-chamber="emissary">
      <div class="cc-pick-stage"><img src="combat/sprites/emissary-boss/idle.png" alt="" width="48" style="image-rendering:pixelated"></div>
      <div><h3>The Divine Emissary</h3>
      <p>An untamable Trial: survive 5 rounds against the Emissary and the chamber is passed, but nothing is tamed and nothing is learned. It hardens against every channel you repeat, and it does not pause, study, or wait. Refusing costs nothing. Falling, or leaving after it begins, leaves you Disheartened: your ΦF recovery is hindered by 10% for your next battle.</p>
      <div class="cc-row"><button type="button" class="cc-primary" data-room-emissary-begin>Begin: survive 5 rounds</button></div></div>
    </section>`;
  }
  // The E.create options of the chamber battle: the random-encounter base with the fixed chamber scenario laid over it
  // (mirrors Trial.options; the Tallyman keeps his battle, so the next seed is tried). null if no seed takes.
  function emissaryBattleOptions(seed, deps) {
    if (!deps || !deps.E || !deps.Scenarios) return null;
    for (let i = 0; i < 12; i++) {
      const sd = ((seed >>> 0) + i * 7919) >>> 0;
      const base = deps.E.randomEncounterOptions(sd, deps.loadout, "random", { foughtBeside: [], everything: false, mainCharacter: deps.mainCharacter });
      const out = deps.Scenarios.apply(base, EMISSARY_SCENARIO, sd, { ...(deps.ctx || {}), tier: 2 });
      if (out && out.scenarioBattle === EMISSARY_SCENARIO) return { ...out, tourist: false, kaiba: false, houses: false, startingActor: "player" };
    }
    return null;
  }

  function html(account) {
    const raven = (account.unlocked || []).includes("raven") ? `<section class="cc-hall-offer" data-trial-chamber="raven">
      <div class="cc-pick-stage"><img src="combat/sprites/raven/idle.png" alt="" width="48" style="image-rendering:pixelated"></div>
      <div><h3>The Raven’s Choice <small class="cc-good">Already tamed</small></h3>
      <p>The Raven is already in your Palace. Its branch choice is not yet open.</p></div>
    </section>` : "";
    return `<div class="cc-card cc-room-of-trials" role="dialog" aria-label="${title}">
      <header><h2>${title}</h2><button type="button" data-room-back>Back to character sheet</button></header>
      ${raven}
      ${emissaryHtml()}
      <section data-trial-chamber="ordeals">${Trial.list(account).map(Wing.rowHtml).join("")}</section>
      <button type="button" data-room-back>Refuse Trial</button>
    </div>`;
  }

  function mount(ov, deps) {
    ov.hidden = false;
    ov.innerHTML = html(deps.account());
    Wing.wireBegin(ov, deps);
    const begin = ov.querySelector("[data-room-emissary-begin]");
    if (begin) begin.onclick = () => deps.beginEmissary && deps.beginEmissary();
    ov.querySelectorAll("[data-room-back]").forEach((button) => { button.onclick = deps.back; });
    ov.querySelector("[data-room-back]").focus();
  }

  function attach(ov, deps) {
    const header = ov.querySelector(".cc-sheet header");
    if (!header || header.querySelector("#ccSheetTrials")) return;
    const button = ov.ownerDocument.createElement("button");
    button.type = "button";
    button.id = "ccSheetTrials";
    button.textContent = title;
    button.onclick = () => mount(ov, deps);
    header.appendChild(button);
  }

  function started(account, s) {
    if (!account) return null;
    let next = account, changed = false;
    if (account.emissaryPending) {
      next = { ...next, emissaryPending: false, disheartened: true };
      changed = true;
    }
    if (isChamber(s)) {
      next = { ...next, emissaryPending: true };
      changed = true;
    }
    return changed ? next : null;
  }

  function settle(account, s) {
    const next = account || {};
    if (!isChamber(s)) return { account: next, lines: [] };
    const P = s.actors && s.actors.player;
    const won = !!(s.outcome && s.outcome.winner === "player" && P && !P.defeated && (P.lf || 0) > 0);
    if (won) return { account: { ...next, emissaryPending: false }, lines: [] };
    return { account: { ...next, emissaryPending: false, disheartened: true }, lines: [FAIL_LINE] };
  }

  function apply(account, s, { practice } = {}) {
    if (practice || !account || !account.disheartened || !s || !s.actors || !s.actors.player) {
      return { account, applied: false, popup: null };
    }
    const P = s.actors.player;
    P.status = P.status || {};
    P.status.disheartened = { regenMul: REGEN_MUL };
    (s.log || (s.log = [])).push({ round: s.round, kind: "status", actor: "player", text: POPUP });
    return { account: { ...account, disheartened: false }, applied: true, popup: POPUP };
  }

  return { html, attach, emissaryBattleOptions, EMISSARY_SCENARIO, started, settle, apply, POPUP, REGEN_MUL };
});
