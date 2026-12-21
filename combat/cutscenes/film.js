"use strict";
// The film player any battle can open (muse-christmas-villains-daughter-spec CVD1v; R-20261219-42). It covers the battle, plays one
// video with Skip, and shows the film's still picture with Continue when the video cannot load, stops arriving or may not start by itself.
// A film must never hold a battle: every way out calls done() exactly once, and a picture that is missing too still leaves Continue.
//   film = { id, src, still, title, alt }      paths from the web/ folder, like the art in loading.js
//   open(ctx, done) → { el, retire() } or null   ctx { doc, parent, film, test, muted, calm, every, stop }
//        null: nothing opened and done is never called (a test battle, no film, no page); the caller goes straight on
//        calm: the player asked for less motion, so it opens on the still with Watch
//        retire(): take it down without done() (the player left the battle)
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ConceptCombatFilm = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const RULES = { tickMs: 1000, stallMs: 8000 };   // how long a film may stand still before its picture takes over

  function open(ctx, done) {
    const { doc, parent, film, test = false, muted = false, calm = false } = ctx || {};
    if (test || !doc || !parent || !film?.src) return null;
    const every = ctx.every || ((f, ms) => setInterval(f, ms)), stop = ctx.stop || ((h) => clearInterval(h));
    const at = (path) => (doc.baseURI ? new URL(path, doc.baseURI).href : path);
    const box = doc.createElement("div");
    box.className = "cc-film"; box.tabIndex = -1;
    box.setAttribute("role", "dialog"); box.setAttribute("aria-modal", "true"); box.setAttribute("aria-label", film.title);
    const make = (tag, set) => { const el = doc.createElement(tag); Object.assign(el, set); box.appendChild(el); return el; };
    const still = make("img", { className: "cc-film-still", alt: film.alt || film.title, hidden: true });
    const video = make("video", { className: "cc-film-video", preload: "auto", playsInline: true, muted });
    const row = doc.createElement("div"); row.className = "cc-film-row"; box.appendChild(row);
    const button = (name, text, onclick, primary) => {
      const el = doc.createElement("button"); el.type = "button"; el.textContent = text; el.setAttribute(`data-film-${name}`, ""); el.onclick = onclick;
      if (primary) el.className = "cc-primary"; row.appendChild(el); return el;
    };
    const behind = [...(parent.children || [])].filter((el) => !el.inert);
    let closed = false, watch = null, last = -1, idle = 0;
    const rest = () => { if (watch != null) stop(watch); watch = null; };
    const down = () => {
      if (closed) return false;
      closed = true; rest();
      try { video.pause(); video.removeAttribute("src"); video.load(); } catch { /* it never started */ }
      for (const el of behind) el.inert = false;
      box.remove(); return true;
    };
    const finish = () => { if (down()) done(); };
    const focus = (el) => { try { el.focus(); } catch { /* no focus in a bare document */ } };

    const watchBtn = button("watch", "Watch", () => play());
    const go = button("continue", "Continue", finish, true);
    const skip = button("skip", "Skip", finish);

    function showStill(canWatch) {
      if (closed) return;
      rest();
      try { video.pause(); } catch { /* it never started */ }
      video.hidden = true; still.hidden = false; if (!still.src) still.src = at(film.still);
      watchBtn.hidden = !canWatch; go.hidden = false; skip.hidden = true;
      focus(canWatch ? watchBtn : go);
    }
    function play() {
      if (closed) return;
      video.hidden = false; still.hidden = true; watchBtn.hidden = true; go.hidden = true; skip.hidden = false;
      if (!video.src) video.src = at(film.src);
      last = -1; idle = 0; rest();
      watch = every(() => {   // counts ticks, not the clock: a page in the background is paused, not stuck
        if (doc.hidden) return;
        if (video.currentTime !== last) { last = video.currentTime; idle = 0; return; }
        idle += RULES.tickMs; if (idle >= RULES.stallMs) showStill(false);
      }, RULES.tickMs);
      focus(skip);
      let p; try { p = video.play(); } catch { showStill(false); return; }
      p?.catch?.((e) => { if (!video.hidden) showStill(e?.name === "NotAllowedError"); });   // the browser wants a click first: offer one
    }
    still.onerror = () => { still.hidden = true; };
    video.onended = finish;
    video.onerror = () => { if (video.src && !video.hidden) showStill(false); };
    box.onkeydown = (e) => { if (e.key === "Escape") { e.preventDefault?.(); e.stopPropagation?.(); finish(); } };

    for (const el of behind) el.inert = true;
    parent.appendChild(box);
    if (calm) showStill(true); else play();
    return { el: box, retire: () => { down(); } };
  }
  return { RULES, open };
});
