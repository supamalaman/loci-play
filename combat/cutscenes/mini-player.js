"use strict";
// Mini video player (loop#1a2a683b3dc; R-20261223-112, R-20261223-114). A small framed window over the
// battlefield edge. It plays a clip, never stops the battle, closes itself or with one press, and never
// covers the action buttons (it lives inside the arena). Given a clip, a still, a title and a description.
// Optional tile: open just above that body, pointer to it, moved inward if it would leave the parent.
//   clip = { src, still, title, description, alt }
//   open(ctx, done) → { el, retire(), wait } or null
//        ctx { doc, parent, clip, test, muted, calm, tile, wait, view, every, stop }
//        null: a test battle, no clip, no page; done is never called
//        wait: the caller should hold results until done() if the battle has already ended
//        tile: { x, y, w, h } in parent pixels; omitted → top-right edge
//        calm: less motion, so it opens on the still
//        retire(): take it down without done()
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ConceptCombatMiniPlayer = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const RULES = { tickMs: 1000, stallMs: 8000, width: 220, height: 168, pad: 8, pointer: 10 };
  const CRYPTO = {
    src: "combat/cutscenes/cryptobiosphere-arrival.mp4",
    still: "combat/cutscenes/cryptobiosphere-still.jpg",
    title: "Cryptobiosphere",
    description: "Something old and slow rises out of the broken ground.",
    alt: "The Cryptobiosphere rising from the broken ground."
  };
  const RISE = /rises out of the broken ground/;

  function riseFromLog(log, from) {
    const list = log || [];
    for (let i = from || 0; i < list.length; i++) {
      const e = list[i];
      if (e && e.kind === "cryptobiosphere" && RISE.test(e.text || "")) return i;
    }
    return -1;
  }
  function holdResults(wait, open, outcome) { return !!(wait && open && outcome); }

  function layout(box, parent, tile, view) {
    const pw = (view && view.w) || parent.clientWidth || 0;
    const ph = (view && view.h) || parent.clientHeight || 0;
    const bw = RULES.width, bh = RULES.height, pad = RULES.pad;
    let left, top, pointer = "";
    if (tile && pw && ph) {
      const cx = tile.x + (tile.w || 0) / 2;
      left = cx - bw / 2;
      top = tile.y - bh - RULES.pointer;
      pointer = "bottom";
      if (top < pad) { top = tile.y + (tile.h || 0) + RULES.pointer; pointer = "top"; }
      left = Math.max(pad, Math.min(left, pw - bw - pad));
      top = Math.max(pad, Math.min(top, ph - bh - pad));
      const px = Math.max(12, Math.min(cx - left, bw - 12));
      if (typeof box.style?.setProperty === "function") box.style.setProperty("--mini-pointer-x", px + "px");
      else box.style["--mini-pointer-x"] = px + "px";
    } else {
      left = pw ? Math.max(pad, pw - bw - pad) : pad;
      top = pad;
    }
    box.style.left = left + "px";
    box.style.top = top + "px";
    box.dataset.left = String(Math.round(left));
    box.dataset.top = String(Math.round(top));
    box.dataset.pointer = pointer;
    const tip = box.querySelector(".cc-mini-pointer");
    if (tip) { tip.hidden = !pointer; tip.dataset.side = pointer; }
  }

  function open(ctx, done) {
    const { doc, parent, clip, test = false, muted = false, calm = false } = ctx || {};
    if (test || !doc || !parent || !clip?.src) return null;
    const every = ctx.every || ((f, ms) => setInterval(f, ms)), stop = ctx.stop || ((h) => clearInterval(h));
    const at = (path) => (doc.baseURI ? new URL(path, doc.baseURI).href : path);
    const box = doc.createElement("div");
    box.className = "cc-mini"; box.tabIndex = -1;
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-label", clip.title);
    if (clip.description) box.setAttribute("aria-description", clip.description);
    const make = (tag, set) => { const el = doc.createElement(tag); Object.assign(el, set); box.appendChild(el); return el; };
    const still = make("img", { className: "cc-mini-still", alt: clip.alt || clip.title, hidden: true });
    const video = make("video", { className: "cc-mini-video", preload: "auto", playsInline: true, muted });
    make("p", { className: "cc-mini-title", textContent: clip.title });
    make("span", { className: "cc-mini-pointer", hidden: true });
    let closed = false, watch = null, last = -1, idle = 0;
    const rest = () => { if (watch != null) stop(watch); watch = null; };
    const down = () => {
      if (closed) return false;
      closed = true; rest();
      try { video.pause(); video.removeAttribute("src"); video.load(); } catch { /* it never started */ }
      box.remove(); return true;
    };
    const finish = () => { if (down()) done(); };
    const focus = (el) => { try { el.focus(); } catch { /* no focus in a bare document */ } };
    const closeBtn = make("button", { type: "button", className: "cc-mini-close", textContent: "Close" });
    closeBtn.setAttribute("data-mini-close", "");
    closeBtn.onclick = finish;

    function showStill() {
      if (closed) return;
      rest();
      try { video.pause(); } catch { /* it never started */ }
      video.hidden = true; still.hidden = false; if (!still.src) still.src = at(clip.still);
      focus(closeBtn);
    }
    function play() {
      if (closed) return;
      video.hidden = false; still.hidden = true;
      if (!video.src) video.src = at(clip.src);
      last = -1; idle = 0; rest();
      watch = every(() => {
        if (doc.hidden) return;
        if (video.currentTime !== last) { last = video.currentTime; idle = 0; return; }
        idle += RULES.tickMs; if (idle >= RULES.stallMs) showStill();
      }, RULES.tickMs);
      focus(closeBtn);
      let p; try { p = video.play(); } catch { showStill(); return; }
      p?.catch?.(() => { if (!video.hidden) showStill(); });
    }
    still.onerror = () => { still.hidden = true; };
    video.onended = finish;
    video.onerror = () => { if (video.src && !video.hidden) showStill(); };
    box.onkeydown = (e) => { if (e.key === "Escape") { e.preventDefault?.(); e.stopPropagation?.(); finish(); } };

    parent.appendChild(box);
    layout(box, parent, ctx.tile, ctx.view);
    if (calm) showStill(); else play();
    return { el: box, wait: !!ctx.wait, retire: () => { down(); } };
  }
  return { RULES, CRYPTO, riseFromLog, holdResults, open };
});
