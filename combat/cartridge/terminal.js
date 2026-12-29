"use strict";
// C1. The finished battle tells the UI which tiles are still free. The prop travels
// with the arena for replay, outside the objects that redirect pickups, stop shots,
// change step costs, or can be awakened. Only its own action and drawing read it.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ConceptCombatTerminal = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const key = (x, y) => `${x},${y}`;
  const dirs = [[0, -1], [-1, 0], [1, 0], [0, 1]];
  function place(s, { V, G, footprint, seededChance, rules, kind, testBattle, practiceBattle, scripted, setup = {} }) {
    const a = s.arena, seed = s.seed;
    if (kind !== "plain" || testBattle || practiceBattle || scripted || !a.generated || a.terminal || s.themedBattle || s.sealedFight ||
        setup.theme || setup.vignette || setup.bossRush || setup.rules?.scenario ||
        s.encounter !== "randomEncounter" || !["classic", "survive", "totalVictory"].includes(s.mode)) return null;
    if (seededChance("cartridge-terminal:" + seed) >= rules.terminalRate) return null;
    const taken = new Set();
    for (const unit of [...Object.values(s.actors), ...s.wild]) for (const [x, y] of footprint(unit)) taken.add(key(x, y));
    for (const o of [...a.objects, ...(a.pickups || []), ...s.barriers]) taken.add(key(o.x, o.y));
    for (const st of a.structures || []) for (const t of st.tiles || []) taken.add(key(t.x, t.y));
    for (const pair of [...(a.spawns?.player || []), ...(a.spawns?.enemy || []), ...(a.objectives || [])]) taken.add(key(...pair));
    const walk = G.walkCosts(a, [s.actors.player.x, s.actors.player.y]);
    let first = null;
    a.map.forEach((row, y) => [...row].forEach((_, x) => {
      if (taken.has(key(x, y)) || !walk.has(key(x, y))) return;
      if (!dirs.some(([dx, dy]) => walk.has(key(x + dx, y + dy)))) return;
      const i = y * a.map[0].length + x;
      const rank = seededChance(`cartridge-tile:${seed}:${i}`);
      if (!first || rank < first.rank) first = { x, y, rank };
    }));
    if (!first) return null;
    return { ...V.makeObject("ancientTerminal", first.x, first.y, 1), id: "ancientTerminal" };
  }

  function beside(s, a, H) {
    const o = s.arena.terminal;
    if (!o || o.type !== "ancientTerminal" || a.defeated || !H.dreamSame(s, a.x, a.y, o.x, o.y)) return null;
    const gaps = H.footprint(a).map(([x, y]) => Math.abs(x - o.x) + Math.abs(y - o.y));
    return Math.min(...gaps) === 1 ? o : null;
  }
  const cost = (s) => s.rules.actionCosts.utility;
  function use(s, a, act, H) {
    const o = beside(s, a, H);
    if (!o || !Array.isArray(act.target) || act.target[0] !== o.x || act.target[1] !== o.y) return "Stand beside the ancient terminal to Jack In.";
    if (s.terminalVisits?.includes(a.id)) return "This fighter has already used the terminal.";
    if (H.grappled(s, a) || a.status?.held) return "You cannot Jack In while held.";
    if (a.status?.soothed) return "You cannot Jack In while soothed.";
    if (s.trial && !s.trial.over) return "You cannot Jack In while court is in session.";
    const error = H.spendTempo(s, a, cost(s), "Jack In");
    if (error) return error;
    (s.terminalVisits ||= []).push(a.id);
    H.log(s, { kind: "jackIn", actor: a.id, tiles: [[o.x, o.y]], text: H.C.rules.cartridge.pauseText });
  }
  function rows(s, a, H, preview) {
    const o = beside(s, a, H);
    if (!o) return [];
    const act = { type: "jackIn", actor: a.id, target: [o.x, o.y] }, price = Math.round(cost(s) * H.costMul(s, a));
    const p = preview(s, act);   // The map gates the base cost. Both displays show the adjusted price.
    return [{ act, label: `Jack In · ${price} AP`, cost: cost(s), price, off: !p.ok, why: p.ok ? "" : p.error, help: H.C.rules.cartridge.terminalText }];
  }

  // A weathered cabinet with a recessed green screen and a lit cursor. It uses the
  // same upright projection and occlusion rectangle as other things on the map.
  const cabinet = [
    "   ########   ",
    "  #TTTTTTTT#  ",
    " #TSSSSSSSSB# ",
    " #S########B# ",
    " #S#GGgggg#B# ",
    " #S#gGgggg#B# ",
    " #S#GggWWg#B# ",
    " #S########B# ",
    "  #TSSSSSSB#  ",
    " #TTTTTTTTSS# ",
    "#S#B#B#B##WBB#",
    "#SBBBBBBBBBBX#",
    " ##SSSSSSSBX# ",
    "  #SBXBBB#BX# ",
    "  #SBXBBX#BX# ",
    " ##BXXXXXXX## ",
    "#SBBBBBBBBBBX#",
    " ############ ",
  ];
  function draw(g, x, y, tw, th) {
    const palette = { "#": "#182023", T: "#f3dea6", S: "#ac9873", B: "#685846", X: "#3b3933", G: "#60ebb2", g: "#177360", W: "#ffffb9" };
    const u = Math.max(1, Math.floor(Math.min(tw / 15, th / 13)));
    const left = Math.round(x + tw / 2 - 7 * u), bottom = Math.round(y + th * 0.88), top = bottom - cabinet.length * u;
    g.save();
    cabinet.forEach((row, j) => [...row].forEach((c, i) => {
      if (c === " ") return;
      g.fillStyle = palette[c];
      g.fillRect(left + i * u, top + j * u, u, u);
    }));
    g.restore();
    return [left, top, left + 14 * u, bottom];
  }

  // The same battle stays mounted. A child owns input until it calls done, even if
  // the turn engine is asked to pump from a different control in the meantime.
  function suspend(doc, stop, resume) {
    let current = null;
    function open(mount) {
      if (current) return false;
      const shell = doc.createElement("dialog"), focus = doc.activeElement;
      const visit = { shell };
      current = visit;
      const done = () => {
        if (current !== visit) return;
        current = null;
        shell.close();
        shell.remove();
        if (focus?.isConnected) focus.focus();
        resume();
      };
      shell.addEventListener("cancel", (e) => e.preventDefault());
      // A native close can bypass the child's Quit button. Drop its input listeners
      // before resuming. A queued close from a previous visit must not end this one.
      shell.addEventListener("close", () => {
        if (current !== visit) return;
        try { visit.child?.close(); } finally { done(); }
      }, { once: true });
      doc.body.append(shell);
      try {
        stop();
        shell.showModal();
        visit.child = mount(shell, done);
        return true;
      } catch (err) {
        done();
        throw err;
      }
    }
    return { open, get active() { return !!current; }, close() { current?.child?.close(); } };
  }

  function mount(shell, done, root, text) {
    const doc = shell.ownerDocument;
    shell.className = "cc-terminal";
    shell.setAttribute("aria-label", "Ancient Terminal");
    const banner = doc.createElement("div");
    banner.className = "cc-terminal-hold";
    banner.setAttribute("role", "status");
    banner.textContent = text;
    const style = doc.createElement("style");
    const sideways = "(pointer:coarse) and (max-height:329px) and (min-width:384px)";
    style.textContent = `.cc-terminal[open]{border:0;padding:0;margin:0;max-width:none;max-height:none;width:100vw;height:100dvh;background:#0b080a}
.cc-terminal-hold{position:fixed;inset:0 0 auto;z-index:10001;color:#b4e5c7;background:#0b080a;text-align:center;font:600 14px/28px system-ui}
.cc-terminal .loci-console{top:28px}
@media(pointer:coarse) and (max-height:329px){.cc-terminal .loci-console{gap:4px}}
@media ${sideways}{.cc-terminal .loci-console{grid-template-columns:auto auto;align-items:center;gap:8px}
.cc-terminal .loci-console .pad{width:216px;padding:0}.cc-terminal .loci-console .acts{flex-direction:column}}`;
    shell.append(style, banner);
    const K = root.ConceptCombatConsole;
    // Keep C0's integer scale even when the banner uses the last few pixels above a full screen.
    function fit() {
      const canvas = shell.querySelector("canvas"), pad = shell.querySelector(".pad");
      const side = pad.offsetHeight && root.matchMedia(sideways).matches;
      const gap = parseFloat(root.getComputedStyle(pad.parentElement).gap);
      const roomW = shell.clientWidth - (side ? pad.offsetWidth + gap : 0);
      const roomH = shell.clientHeight - banner.offsetHeight - (side || !pad.offsetHeight ? 0 : pad.offsetHeight + gap);
      const scale = Math.max(1, Math.floor(Math.min(roomW / K.W, roomH / K.H)));
      canvas.style.width = `${K.W * scale}px`;
      canvas.style.height = `${K.H * scale}px`;
    }
    // C2 supplies the data file. There is no fallback game in a shipping page.
    const child = K.mount(shell, root.ConceptCombatCartridge, { graph: root.ConceptCombatGraphData,
      onClose() { root.removeEventListener("resize", fit); done(); } });
    fit();
    root.addEventListener("resize", fit);
    return child;
  }

  return { place, use, rows, draw, suspend, mount };
});
