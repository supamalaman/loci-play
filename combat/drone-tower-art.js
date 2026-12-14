"use strict";
// Drone tower art (claude-drone-tower-art-spec TA1–TA4; Mala, 2026-11-16).
// TA3: one attack-drone sortie per logged tower shot — out along the beam tiles, back to the bay;
// tower shows launch outbound and recall inbound. Drawn only; never holds a turn (T6b).
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(typeof require === "function" ? require : null, root);
  else root.ConceptCombatDroneTowerArt = factory(null, root);
})(typeof self !== "undefined" ? self : this, function (req, root) {
  const FOLDER = "sci-fi-tower";
  const FIT = { w: 1.1, h: 1.5 };
  const FOOT = 0.88;
  const OUT_MS = 280;
  const BACK_MS = 320;
  const STAGGER_MS = 45;
  const DRONE_FIT = 0.34;   // about a third of a tile wide (spec 1.4)

  function damaged(o) {
    return o.maxHp != null && (o.hp ?? 0) <= o.maxHp / 2;
  }

  function overclocked(o, s) {
    if (!s?.actors || !o.tower?.owner) return false;
    const owner = s.actors[o.tower.owner];
    const h = owner?.status?.holoSwarm;
    return !!(h && owner.ownerTurns <= h.until);
  }

  function alert(o, s, H) {
    if (!s?.actors || !o.tower || !H?.dist || !H?.hasSight) return false;
    if (o.tower.watched === s.round) return false;
    const owner = s.actors[o.tower.owner];
    if (!owner || owner.defeated) return false;
    const R = s.rules?.droneTowers; if (!R) return false;
    const range = R.range + (o.type === "dataCenter" ? (R.dataCenterRange || 0) : 0);
    for (const t of Object.values(s.actors)) {
      if (!t || t.defeated || t.notArrived || t.side === owner.side) continue;
      if (H.dist(s, o.x, o.y, t.x, t.y) <= range && H.hasSight(s, o.x, o.y, t.x, t.y)) return true;
    }
    return false;
  }

  // --- TA3 sorties (draw layer only) ---
  const sorties = [];
  let seq = 0;

  function fxNorm(tiles) {
    const Fx = (root && root.ConceptCombatFx) || (req ? (() => { try { return req("./fx.js"); } catch { return null; } })() : null);
    if (Fx && typeof Fx.normalizeTiles === "function") return Fx.normalizeTiles(tiles);
    const out = [];
    if (!tiles) return out;
    for (const t of tiles) {
      if (Array.isArray(t) && t.length >= 2) out.push([+t[0], +t[1]]);
      else if (t && Number.isFinite(t.x) && Number.isFinite(t.y)) out.push([t.x, t.y]);
    }
    return out;
  }

  function prune(now) {
    for (let i = sorties.length - 1; i >= 0; i--) {
      const s = sorties[i];
      if (now - s.t0 >= s.outMs + s.backMs) sorties.splice(i, 1);
    }
  }

  function phaseAt(s, now) {
    const t = now - s.t0;
    if (t < 0) return { phase: "wait", u: 0 };
    if (t < s.outMs) return { phase: "out", u: t / s.outMs };
    if (t < s.outMs + s.backMs) return { phase: "back", u: (t - s.outMs) / s.backMs };
    return { phase: "done", u: 1 };
  }

  function pointAlong(path, u) {
    if (!path.length) return [0, 0];
    if (path.length === 1) return path[0].slice();
    const clamped = Math.max(0, Math.min(1, u));
    const f = clamped * (path.length - 1);
    const i = Math.min(path.length - 2, Math.floor(f));
    const frac = f - i;
    const a = path[i], b = path[i + 1];
    return [a[0] + (b[0] - a[0]) * frac, a[1] + (b[1] - a[1]) * frac];
  }

  function noteShot(entry, now = Date.now()) {
    if (!entry || entry.kind !== "effect" || entry.tower == null || !entry.tiles) return null;
    const pathOut = fxNorm(entry.tiles);
    if (pathOut.length < 2) return null;
    prune(now);
    const stagger = sorties.filter((s) => now - s.t0 < 220).length * STAGGER_MS;
    const s = {
      id: ++seq,
      towerId: entry.tower,
      pathOut,
      pathBack: pathOut.slice().reverse(),
      t0: now + stagger,
      outMs: OUT_MS,
      backMs: BACK_MS,
    };
    sorties.push(s);
    return s;
  }

  function noteLog(entries, now = Date.now()) {
    const out = [];
    if (!entries) return out;
    for (const e of entries) {
      const s = noteShot(e, now);
      if (s) out.push(s);
    }
    return out;
  }

  function towerFlight(towerId, now = Date.now()) {
    prune(now);
    let best = null;
    for (const s of sorties) {
      if (s.towerId !== towerId) continue;
      const ph = phaseAt(s, now);
      if (ph.phase === "out" || ph.phase === "back") {
        if (!best || s.t0 >= best.t0) best = { sortie: s, ...ph };
      }
    }
    return best;
  }

  function clearSorties() { sorties.length = 0; }

  function spriteFor(o, s, H, now) {
    if (!o || !o.tower || o.dead || (o.hp ?? 0) <= 0) return null;
    const flight = towerFlight(o.id, now != null ? now : Date.now());
    if (flight?.phase === "out") return "launch";
    if (flight?.phase === "back") return "recall";
    if (damaged(o)) return "damaged";
    if (overclocked(o, s)) return "overclocked";
    if (alert(o, s, H)) return "alert";
    return "idle";
  }

  // TA4: the tile tooltip's line, "Drone tower (Agent Swarm), 2 of 3". The count is the engine's own (class-runtime.js towersOf, passed in).
  function infoLine(o, s, towersOf) {
    const owner = o?.tower && !o.dead && (o.hp ?? 0) > 0 ? s?.actors?.[o.tower.owner] : null, R = s?.rules?.droneTowers;
    if (!owner || !R || typeof towersOf !== "function") return null;
    return `Drone tower (${owner.name}), ${towersOf(s, owner).length} of ${R.max}`;
  }

  const src = (id) => `combat/sprites/${FOLDER}/${id}.png`;
  const images = new Map();
  function image(id, redraw) {
    if (typeof Image === "undefined" || typeof document === "undefined") return null;
    if (!images.has(id)) {
      const img = new Image(); img.src = new URL(src(id), document.baseURI).href;
      img.onload = () => { if (redraw) redraw(); }; img.onerror = () => {}; images.set(id, img);
    }
    const img = images.get(id); return img && img.complete && img.naturalWidth ? img : null;
  }

  function place(box, x, y, tw, th, foot = 0) {
    const k = Math.min(tw * FIT.w / box.w, th * FIT.h / box.h), dw = box.w * k, dh = box.h * k, bottom = y - foot + th * FOOT;
    return [x + tw / 2 - dw / 2, bottom - dh, x + tw / 2 + dw / 2, bottom];
  }

  function drawOver(g, o, drawn, x, y, tw, th, opts = {}) {
    const id = spriteFor(o, opts.state, opts.H, opts.now); if (!id) return drawn;
    if (typeof opts.strokeRing === "function") {
      const cx = x + tw / 2, cy = y - (opts.foot || 0) + th * 0.72;
      opts.strokeRing(g, cx, cy, tw * 0.38, th * 0.22, opts.stance || "other");
    }
    const img = opts.image ? opts.image(id) : image(id, opts.redraw); if (!img) return drawn;
    const b = opts.artBox ? opts.artBox(img) : { x: 0, y: 0, w: img.naturalWidth || img.width, h: img.naturalHeight || img.height };
    const r = place(b, x, y, tw, th, opts.foot || 0);
    g.save(); g.imageSmoothingEnabled = false; g.drawImage(img, b.x, b.y, b.w, b.h, r[0], r[1], r[2] - r[0], r[3] - r[1]); g.restore();
    if (opts.log) opts.log(FOLDER, id, o);
    return drawn ? [Math.min(drawn[0], r[0]), Math.min(drawn[1], r[1]), Math.max(drawn[2], r[2]), Math.max(drawn[3], r[3])] : r;
  }

  // projectTile(tx,ty) -> [px,py] top-left of the tile on the canvas.
  function drawSorties(g, projectTile, now = Date.now(), opts = {}) {
    if (typeof projectTile !== "function") return 0;
    prune(now);
    let n = 0;
    const tw = opts.tw || 64, th = opts.th || 48;
    for (const s of sorties) {
      const ph = phaseAt(s, now);
      if (ph.phase !== "out" && ph.phase !== "back") continue;
      // Retire with a fallen tower (pre-mortem d).
      if (opts.objectAt) {
        const o = opts.objectAt(s.towerId);
        if (!o || o.dead || (o.hp ?? 0) <= 0) continue;
      }
      const path = ph.phase === "out" ? s.pathOut : s.pathBack;
      const [tx, ty] = pointAlong(path, ph.u);
      const [px, py] = projectTile(tx, ty);
      const img = opts.image ? opts.image("attack-drone") : image("attack-drone", opts.redraw);
      if (!img) continue;
      const b = opts.artBox ? opts.artBox(img) : { x: 0, y: 0, w: img.naturalWidth || img.width, h: img.naturalHeight || img.height };
      const k = Math.min(tw * DRONE_FIT / b.w, th * DRONE_FIT / b.h);
      const dw = b.w * k, dh = b.h * k;
      const dx = px + tw / 2 - dw / 2, dy = py + th * 0.35 - dh;
      g.save(); g.imageSmoothingEnabled = false;
      g.drawImage(img, b.x, b.y, b.w, b.h, dx, dy, dw, dh);
      g.restore();
      n++;
    }
    return n;
  }

  function activeSorties(now = Date.now()) {
    prune(now);
    return sorties.slice();
  }

  return {
    FOLDER, FIT, FOOT, OUT_MS, BACK_MS, STAGGER_MS, DRONE_FIT,
    spriteFor, damaged, overclocked, alert, infoLine, src, place, drawOver,
    noteShot, noteLog, clearSorties, towerFlight, phaseAt, pointAlong, drawSorties, fxNorm,
  };
});
