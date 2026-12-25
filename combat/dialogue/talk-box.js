"use strict";
// Dialogue D1 (muse-dialogue-spec): battle bubbles that grow in, type out with
// the speaker's blip, stay for the reading time, are never cut, and wait their
// turn. Pure: time goes in, bubble states come out — the battle clock never
// waits on typing. ui.js owns the canvas and the sound. The talk box (D2) is further down.
//
// Numbers (AP-overridable): grow 180 ms, type 45 chars/s, stay 1800 ms + 50 ms
// per character (Mala, 2026-12-23: a bit longer), two bubbles on screen at once. Reduced motion shows whole
// words immediately with no blip. No blip with sound off or a recorded voice.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ConceptCombatTalkBox = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const GROW_MS = 180, TYPE_CPS = 45, READ_BASE_MS = 1800, READ_PER_CHAR_MS = 50, ON_SCREEN = 2, GAP = 10;
  const clamp01 = (v) => Math.max(0, Math.min(1, v));
  const typeDur = (text) => (text.length / TYPE_CPS) * 1000;
  const readDur = (text) => READ_BASE_MS + text.length * READ_PER_CHAR_MS;
  // A waiting line's time starts on its turn. It starts once fewer than two are up, which also keeps the order, and once
  // its own fighter has finished: one bubble to a head. The times are set here, once, so nothing on screen moves them.
  function enqueue(queue, line) {
    const text = String(line.text ?? "").trim().replace(/\s+/g, " ");
    const b = { text, actor: line.actor, speaker: line.speaker, name: line.name, heads: line.heads, face: line.face, event: line.event, arrivedAt: line.at ?? 0 };
    const ends = queue.map((x) => x.until).sort((p, q) => q - p), own = queue.filter((x) => x.actor === b.actor).map((x) => x.until);
    b.showStart = Math.max(b.arrivedAt, ends[ON_SCREEN - 1] ?? 0, ...own);
    b.until = b.showStart + typeDur(b.text) + readDur(b.text);
    return queue.concat([b]);
  }
  // The battle was held (a narrator's scene, an attack scene): the bubbles' clock stood still, so every line, half said or waiting, goes on from
  // where it was. A line said during the hold is queued at the moment the hold began, so it keeps its turn behind the lines already up.
  const later = (queue, by) => queue.map((b) => Object.assign(b, { arrivedAt: b.arrivedAt + by, showStart: b.showStart + by, until: b.until + by }));
  function stateOf(b, now, opts) {
    const o = opts || {};
    const shown = o.reducedMotion ? b.text.length : Math.min(b.text.length, Math.floor(Math.max(0, now - b.showStart) / 1000 * TYPE_CPS));
    return { ...b, ref: b, grow: clamp01((now - b.showStart) / GROW_MS), shown, typing: shown < b.text.length };
  }
  function visible(queue, now, opts) {
    return queue.filter((b) => b.showStart <= now && now < b.until).slice(-ON_SCREEN).map((b) => stateOf(b, now, opts));
  }
  function wantsBlip(bubble, now, opts) {
    const o = opts || {};
    if (o.soundOff || o.recordedVoice || o.reducedMotion) return false;
    return stateOf(bubble, now, o).typing;
  }
  // Word wrap that never cuts: a long line takes more rows, and a word wider than the bubble is broken across rows, never dotted.
  function wrapLines(text, measure, maxWidth) {
    const lines = [];
    for (let word of String(text).split(/\s+/)) {
      const line = lines[lines.length - 1], next = line ? `${line} ${word}` : word;
      if (line && measure(next) <= maxWidth) { lines[lines.length - 1] = next; continue; }
      while (measure(word) > maxWidth && word.length > 1) { let n = word.length - 1; while (n > 1 && measure(word.slice(0, n)) > maxWidth) n--; lines.push(word.slice(0, n)); word = word.slice(n); }
      lines.push(word);
    }
    return lines.length ? lines : [""];
  }
  // The rows as typed so far. The rows are those of the whole line, so the bubble keeps one size and no word jumps to the next row.
  function typed(lines, shown, whole) {
    if (shown >= whole) return lines;
    let left = shown; return lines.map((row) => { const said = row.slice(0, Math.max(0, left)); left -= row.length + 1; return said; });
  }
  // Where a bubble stands so it covers none of those already placed: its own spot, else above them, else beside them.
  function place(box, placed, bounds) {
    const hits = (b) => placed.some((o) => b.left < o.left + o.width + GAP && o.left < b.left + b.width + GAP && b.top < o.top + o.height + GAP && o.top < b.top + b.height + GAP);
    const fits = (b) => b.left >= 8 && b.top >= 8 && b.left + b.width <= bounds.width - 8 && b.top + b.height <= bounds.height - 8;
    const tries = placed.flatMap((o) => [{ ...box, top: o.top - box.height - GAP }, { ...box, left: o.left + o.width + GAP }, { ...box, left: o.left - box.width - GAP }, { ...box, top: o.top + o.height + GAP }]);
    return !hits(box) ? box : tries.find((b) => fits(b) && !hits(b)) || box;
  }
  // One soft voice to a speaker: the same name always sounds the same.
  function pitchFor(speaker) { let h = 0; for (const c of String(speaker || "")) h = (h * 31 + c.charCodeAt(0)) >>> 0; return 420 + (h % 24) * 20; }
  // How loud a blip may be, 0 for silent. A battle sound is off until the player switches sound on (R-20261210-03: loci-mute is "0"),
  // and follows the effects volume; audio/sfx.js reads the same two keys and no page loads it yet.
  function volume(storage) {
    try { if (storage.getItem("loci-mute") !== "0") return 0; const v = storage.getItem("loci-sfx-vol"), n = Number(v); return v == null || v === "" || !Number.isFinite(n) ? .75 : Math.min(1, Math.max(0, n)); }
    catch { return 0; }
  }
  // ── The talk box (D2): a conversation that already holds the board, in the box of Mala's mockup (R-20261222-34). ──
  // Pure: scene = { lines, i, since, whole }. A press finishes the line that is typing; the next one moves on. The choices are open
  // only once the last line is whole, and no press opens one: the player moves to a choice first, so a press too many says nothing.
  // Her "..." is a pause (claude/drops-2026-12-19/christmas-daughter/LINES.md), so the typing rests there, and shorter at a full stop.
  const REST = [[/\.\.\.$/, 420], [/[.!?]$/, 160]];
  const restAfter = (said, next) => next === "." || next === undefined ? 0 : (REST.find(([end]) => end.test(said)) || [0, 0])[1];
  const letterMs = 1000 / TYPE_CPS;
  function lettersAt(text, ms) {
    let t = 0;
    for (let n = 0; n < text.length; n++) { t += letterMs + (n ? restAfter(text.slice(Math.max(0, n - 3), n), text[n]) : 0); if (t > ms) return n; }
    return text.length;
  }
  const scene = (lines, now, opts) => ({ lines, i: 0, since: now, whole: !!opts?.reducedMotion, still: !!opts?.reducedMotion });
  function look(sc, now) {
    const line = sc.lines[sc.i] || null, text = line ? line.text : "", shown = sc.whole ? text.length : lettersAt(text, now - sc.since), typing = shown < text.length;
    return { line, shown, typing, last: sc.i >= sc.lines.length - 1, open: !typing && sc.i >= sc.lines.length - 1 };
  }
  // One press: { scene, done }. done: there is nothing left to read.
  function press(sc, now) {
    const at = look(sc, now);
    if (at.typing) return { scene: { ...sc, whole: true }, done: false };
    return at.last ? { scene: sc, done: true } : { scene: { ...sc, i: sc.i + 1, since: now, whole: sc.still }, done: false };
  }
  // What a key does in the box: "press", "leave", "next" or "back" (move among the choices), "stop" (swallow it), or null (leave it to the page).
  // A held key repeats, and a repeat is never a press; on a button of its own a fresh Enter or Space is the button's.
  function keyDoes({ key, repeat, onButton, open, choices }) {
    if (key === "Escape") return "leave";
    if (key === "Enter" || key === " ") return repeat ? "stop" : onButton ? null : open && choices ? "stop" : "press";
    if (open && choices && (key === "ArrowDown" || key === "ArrowRight")) return "next";
    return open && choices && (key === "ArrowUp" || key === "ArrowLeft") ? "back" : null;
  }
  const isQuiet = (text) => /\.\.\.\S/.test(text);   // a line that begins again after a pause: "...Is it warm, where you're going?"
  // What was said (D4): every line, whole and in the order it came up on the screen. It is this battle's only, and is never saved.
  // `side` colours the row: "ally", "enemy", or "other" for a voice from outside the fight.
  function hear(log, line) {
    const text = String(line?.text ?? "").trim().replace(/\s+/g, " "); if (text) log.push({ name: line.name || "Someone", text, side: line.side || "other", round: line.round || 0 });
    return log;
  }
  const heardText = (log) => log.map((l) => `R${l.round} ${l.name}: ${l.text}`).join("\n");
  // The box itself. o: label · lines [{ who, text }] · cast { who: { name, role, side, head() } } (head: { img, box: [left, top, side], flip }, or null for their first letter)
  //   note: the small print, once the lines are read · choices [{ id, text, off }] or null · leaveText, or none for a talk nobody can leave early · reducedMotion · blip(name) · heard(who, name, text), as each line comes up
  //   on: { say(id), leave() }, one of them once. Gives { el, retire }. Every way out stops the typing.
  function mount(doc, parent, o) {
    const make = (tag, cls, text) => { const n = doc.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
    const clock = () => performance.now(), hasChoices = !!o.choices?.length;
    let sc = scene(o.lines, clock(), o), timer = null, closed = false, drawn = -1, words = 0, wasOpen = false;
    const box = make("div", `cc-talkbox${o.className ? ` ${o.className}` : ""}${o.reducedMotion ? " is-still" : ""}`), row = make("div", "cc-talk-row"), frame = make("div", "cc-talk-frame cc-talk-words");
    box.setAttribute("role", "dialog"); box.setAttribute("aria-label", o.label); box.tabIndex = -1;
    const heads = Object.entries(o.cast).map(([who, c]) => {
      const slot = make("div", `cc-talk-frame cc-talk-head is-${c.side}`), pic = make("canvas"); slot.dataset.talkHead = who; slot.setAttribute("aria-hidden", "true"); pic.width = pic.height = 228; slot.appendChild(pic); return slot;
    });
    // A picture may still be on its way: the frame is drawn again when a better one comes.
    const face = (slot) => {
      const c = o.cast[slot.dataset.talkHead], h = c.head?.() || null, is = h ? h.img.src : "letter"; if (slot.dataset.talkFace === is) return;
      slot.dataset.talkFace = is; const pic = slot.firstChild, g = pic.getContext("2d"); g.clearRect(0, 0, pic.width, pic.height);
      if (h) { g.imageSmoothingEnabled = h.box[2] > pic.width; g.save(); if (h.flip) { g.translate(pic.width, 0); g.scale(-1, 1); } g.drawImage(h.img, h.box[0], h.box[1], h.box[2], h.box[2], 0, 0, pic.width, pic.height); g.restore(); }
      else { g.fillStyle = "#f2e4cc"; g.font = '110px "Pixelify Sans", monospace'; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText((c.name || "?").slice(0, 1), pic.width / 2, pic.height / 2); }
    };
    const plate = make("div", "cc-talk-name"), line = make("p", "cc-talk-line"), said = make("span"), rest = make("span", "cc-talk-rest"), heard = make("p", "cc-talk-heard"), foot = make("div", "cc-talk-foot");
    const note = make("span", "cc-talk-note", o.note), next = make("button", "cc-talk-next", "Next"), leave = make("button", "cc-talk-leave", o.leaveText), list = make("div", "cc-talk-choices");
    line.setAttribute("aria-hidden", "true"); heard.setAttribute("aria-live", "polite"); note.setAttribute("aria-live", "polite"); list.setAttribute("role", "group"); list.setAttribute("aria-label", "What to say");
    next.type = leave.type = "button"; next.dataset.talkNext = "";
    line.append(said, rest); foot.append(note, next, ...(o.leaveText ? [leave] : [])); frame.append(plate, line, heard, foot);
    for (const c of o.choices || []) { const b = make("button", "", c.text); b.type = "button"; b.disabled = !!c.off; b.dataset.talkChoice = c.id; b.onclick = () => end(() => o.on.say(c.id)); list.appendChild(b); }
    row.append(...heads.filter((h) => h.classList.contains("is-left")), frame, ...heads.filter((h) => h.classList.contains("is-right")));
    box.append(...(hasChoices ? [list] : []), row);
    const stop = () => { closed = true; clearTimeout(timer); timer = null; };
    const end = (then) => { if (closed) return; stop(); box.remove(); then(); };
    function paint() {
      const at = look(sc, clock()), who = at.line?.who, c = o.cast[who], fresh = sc.i !== drawn;
      if (fresh) {
        drawn = sc.i; words = 0; box.dataset.talkWho = who || "";
        plate.hidden = !c; plate.textContent = c?.name || ""; if (c?.role) plate.appendChild(make("small", "", c.role)); frame.classList.toggle("is-empty", !at.line); heard.textContent = c ? `${c.name}: ${at.line.text}` : ""; line.hidden = !at.line;
        frame.classList.remove("is-quiet"); heads.forEach((h) => { h.classList.toggle("is-listening", !!who && h.dataset.talkHead !== who); h.classList.remove("is-quiet"); });
        if (at.line) o.heard?.(who, c?.name, at.line.text);
        if (at.line && isQuiet(at.line.text)) heads.find((h) => h.dataset.talkHead === who)?.classList.add("is-quiet");
      }
      heads.forEach(face);
      const text = at.line?.text || "", now = text.slice(0, at.shown); if (said.textContent !== now || rest.textContent.length !== text.length - at.shown) { said.textContent = now; rest.textContent = text.slice(at.shown); }
      const n = at.shown ? text.slice(0, at.shown).split(" ").length : 0; if (at.typing && n > words) o.blip?.(c?.name); words = n;
      next.classList.toggle("is-ready", !at.typing); note.hidden = !at.open || !o.note;
      if (at.open && !wasOpen && hasChoices) { wasOpen = true; if (doc.activeElement === next) box.focus(); }   // onto the box, never onto a choice, and before Next hides and drops the keyboard
      list.hidden = !at.open; next.hidden = at.open && hasChoices;
      if (fresh) row.scrollIntoView?.({ block: "nearest" });   // on a phone the page may be scrolled away from the board: a new line is brought into view
      return at.typing;
    }
    const tick = () => { timer = null; if (closed || !box.isConnected) return; timer = setTimeout(tick, paint() ? 33 : 250); };
    const go = () => { if (closed) return; const p = press(sc, clock()); if (p.done) { if (!hasChoices) end(o.on.leave); return; } sc = p.scene; clearTimeout(timer); tick(); };
    next.onclick = go; leave.onclick = () => end(o.on.leave);
    frame.onclick = (e) => { if (!e.target.closest("button")) go(); };
    box.addEventListener("keydown", (e) => {
      const live = [...list.querySelectorAll("button:not([disabled])")], here = live.indexOf(doc.activeElement);
      const does = keyDoes({ key: e.key, repeat: e.repeat, onButton: here >= 0 || doc.activeElement === leave, open: !list.hidden, choices: hasChoices });
      if (!does) return;
      e.preventDefault(); e.stopPropagation();
      if (does === "leave") { if (o.leaveText) end(o.on.leave); } else if (does === "press") go();
      else if (does !== "stop" && live.length) live[(here < 0 ? (does === "next" ? 0 : live.length - 1) : here + (does === "next" ? 1 : live.length - 1)) % live.length].focus();
    });
    // Space works a button as it is let go: the press was taken above, so letting go must not press again.
    box.addEventListener("keyup", (e) => { if (e.key === " " && !list.contains(e.target) && e.target !== leave) e.preventDefault(); });
    parent.appendChild(box); tick();
    try { (next.hidden ? box : next).focus({ preventScroll: true }); } catch { /* no focus in a bare document */ }
    return { el: box, retire() { stop(); box.remove(); } };
  }
  return { scene, look, press, keyDoes, lettersAt, mount, hear, heardText, enqueue, later, visible, wantsBlip, wrapLines, typed, place, pitchFor, volume, TYPE_CPS, READ_BASE_MS, READ_PER_CHAR_MS, ON_SCREEN };
});
