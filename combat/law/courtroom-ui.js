"use strict";
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./trial.js"));
  else root.ConceptCombatCourtroomUI = factory(root.ConceptCombatTrial);
})(typeof self !== "undefined" ? self : this, function (TR) {
  const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  const art = (file) => `combat/sprites/${file}`;
  const names = { bench: "Bench", dock: "Accused", prosecutor: "Prosecutor", witness: "Witness stand" };

  function cast(vm) {
    const { t, playerSide, actors = {}, portrait } = vm;
    const testimony = t.log.findLast((entry) => entry.speaker)?.speaker;
    const witness = !t.over && testimony?.witnessId && t.units[testimony.witnessId];
    const identity = (id, fallback, sprite) => {
      const live = actors[id];
      return { name: live?.name || t.units[id]?.name || fallback, src: (live && portrait?.(live)) || (vm.practice ? art(sprite) : null) };
    };
    const seats = [
      { role: "bench", name: t.magistrate ? "The Magistrate" : "Local judge", src: art(t.magistrate ? "magistrate/idle.png" : "archivist/idle.png") },
      { role: "dock", side: "defense", ...identity(t.accusedId, "The accused", "neo-warden/idle.png") },
      { role: "prosecutor", side: "prosecution", ...identity(t.prosecutorId, "Court prosecutor", "police-officer/idle.png") },
      { role: "witness", ...(witness ? identity(witness.id, witness.name, "student/idle.png") : { name: "Empty" }) },
    ];
    const speaking = t.over ? "bench" : witness ? "witness" :
      { defense: "dock", prosecution: "prosecutor" }[vm.actingSide || testimony?.side];
    return seats.map((seat) => ({ ...seat, player: !!seat.side && seat.side === playerSide, speaking: speaking === seat.role }));
  }

  function courtroom(vm) {
    return `<section class="cc-court-stage" aria-label="Courtroom">
      ${cast(vm).map((seat) => `<figure class="cc-court-seat" data-court-seat="${seat.role}" ${seat.speaking ? 'data-current="true" aria-current="true"' : ""}>
        <div class="cc-court-person">${seat.src ? `<img src="${esc(seat.src)}" alt="">` : '<span class="cc-court-empty" aria-hidden="true"></span>'}</div>
        <figcaption><span>${names[seat.role]}${seat.player ? ' <b class="cc-court-you">You</b>' : ""}</span><strong>${esc(seat.name)}</strong></figcaption>
      </figure>`).join("")}
    </section>`;
  }

  function favorBar(f, magistrate) {
    const pct = ((f + 12) / 24) * 100;
    return `<div class="cc-pt-favor" aria-label="Favor ${f >= 0 ? "+" : ""}${f}"><div class="cc-pt-zones"><span class="z-sword">${magistrate ? "Sword" : "Guilty"}</span><span class="z-conf">Confiscate</span><span class="z-acq">Acquit</span></div><div class="cc-pt-track"><i style="left:${pct}%"></i></div><small>Favor ${f >= 0 ? "+" : ""}${f} · −2 or lower: ${magistrate ? "the Sword" : "guilty"} · −1 to +1: confiscate · +2 or higher: acquit</small></div>`;
  }

  function docketHover(c) {
    return TR.GLOSSARY[c.status] || TR.GLOSSARY[c.grade] || "";
  }
  function docketItem(c, active, over) {
    const cur = c === active && !over ? ' aria-current="true"' : "";
    return `<li class="cc-pt-count" data-count-status="${esc(c.status)}" title="${esc(docketHover(c))}"${cur}><strong>${esc(c.label)}</strong><small> — ${esc(c.grade)} (${esc(c.status)})</small></li>`;
  }
  function accuseTally(counts) {
    const order = ["sworn", "found", "witnessed", "unproven", "struck"];
    return order.map((g) => {
      const n = (counts || []).filter((c) => c.grade === g).length;
      return n ? `${n} ${g}` : "";
    }).filter(Boolean).join(", ");
  }
  // Investigate U2: mock-trial help lists the pile, then actor-matched testimony.
  function accusePileHelp(entries, testimony, accusedId) {
    const pile = (entries || []).map((e) => `${e.grade} — ${e.delivery || "an unshaped act"}`);
    const body = pile.length ? pile : ["No law evidence filed."];
    const told = (testimony || []).filter((w) => w.actor === accusedId).map((w) => `testimony — ${w.ability || "act"}`);
    return [...body, ...told].join("\n");
  }
  function render(vm) {
    const { t, actions, practice, note, queued, verdict, judgment } = vm;
    const active = t.counts.find((count) => count.status === "open");
    const counts = t.counts.map((c) => docketItem(c, active, t.over)).join("");
    const lines = t.log.map((e) => {
      const speaker = e.speaker;
      const label = (speaker?.witnessId && t.units[speaker.witnessId]?.name) ||
        (speaker?.side === "defense" ? "Defense" : speaker?.side === "prosecution" ? "Prosecution" : "Court");
      return `<li><b>${esc(label)}</b> ${esc(e.text)}${practice && e.lesson ? `<small class="cc-pt-lesson">${esc(e.lesson)}</small>` : ""}</li>`;
    }).join("");
    const plays = actions.map((a, i) => `<button type="button" ${practice ? "data-pt-move" : "data-court-move"}="${i}" ${a.off ? "disabled" : ""}>${esc(a.label)}<small>${esc(a.help)}</small></button>`).join("");
    return `<div class="cc-court-layout">${courtroom(vm)}
      <section class="cc-court-docket" aria-label="Docket">
        <h3>Docket</h3><ul class="cc-pt-counts">${counts}</ul>${favorBar(t.favor, t.magistrate)}
        ${note ? `<p role="status">${esc(note)}</p>` : ""}
        ${queued ? `<p class="cc-court-queued" role="status">Queued for this round · ${esc(queued)}</p>` : ""}
        ${verdict ? `<div class="cc-pt-verdict"><h3>Verdict</h3><ul>${verdict.counts.map((v) => `<li>${esc(v.count)} · <b>${esc(v.verdict)}</b></li>`).join("")}</ul>${verdict.sentences.map((line) => `<p>${esc(line)}</p>`).join("")}${judgment ? `<div class="cc-court-actions" aria-label="Judgment">${plays}</div>` : ""}${practice ? "<p>This was practice. Nothing changed.</p>" : ""}</div>`
          : `<div class="cc-court-actions" aria-label="Legal plays">${plays}</div>`}
      </section>
      ${lines ? `<details class="cc-court-transcript"><summary>Trial transcript</summary><ol class="cc-pt-log">${lines}</ol></details>` : ""}
    </div>`;
  }

  const moves = {
    argue: ["Argue", "Strike a thin count or shift favor on a firm one."],
    press: ["Press the count", "Move favor toward prosecution."],
    evidence: ["Call a witness", "Call the first eligible witness for your side."],
    appeal: ["Appeal for leniency", "Ask the court for favor. Appeals fare worse under the Magistrate."],
    end: ["Rest", "Let the count stand as graded."],
    finalPlea: ["Final plea", "Move favor once per trial. Sworn counts can turn it against you."],
    plead: ["Plead guilty", "End the trial at once: every count guilty one tier lower. A plea never carries the Sword."],   // M2b (1.2)
    vouch: ["Vouch", `Your Full Bond speaks for your character: favor +${Math.max(1, Math.round(TR.TRIAL.exhibitBase * 0.5))}, never a count's grade. Once per trial, not on a sworn count; an honest friend may refuse.`],   // Bonds B6 (law/trial.js vouch)
  };

  function sentenceSummary(t) {   // M2b (1.3): what "Accept judgment" costs, in the verdict screen's own words
    const kinds = (t.verdicts?.sentences || []).map((s) => s.kind);
    const guiltyCounts = (t.verdicts?.counts || []).filter((v) => v.verdict === "guilty");
    const worst = Math.max(0, ...guiltyCounts.map((v) => t.counts?.find((c) => c.id === v.count)?.severity ?? v.severity ?? 1));
    // The trial sets immediate effects. The ledger uses the original counts for jail.
    // An accepted Sword replaces jail, even when a reaction or a friend spares the accused.
    if (kinds.includes("sword")) return "The Sword can kill you. Dodging costs one reaction and leaves you maimed. Even if you dodge or are spared, you lose every level and every feat at battle end.";
    const price = [];
    if (kinds.includes("minor")) price.push("A −25 tempo fine.");
    if (kinds.includes("guilty-trait") || kinds.includes("harsh")) price.push("The Guilty trait now.");
    if (kinds.includes("confiscate")) price.push("A technique may be sealed.");
    if (kinds.includes("incarceration")) price.push("The court orders cuffs.");
    if (worst >= 2) price.push("Jail at battle end can cost you levels and feats.");
    return price.join(" ") || "The sentence stands.";
  }

  function liveView(s, actorId, cost, portrait) {
    const tr = s?.trial, t = tr?.t;
    if (!t || t.form !== "courtroom" || (s.phase !== "action" && !tr.awaitingJudgment && !(s.phase === "over" && tr.over))) return null;   // a guilty verdict asks in any phase: it can come in while an attack waits for an answer
    const side = tr.accusedId === actorId ? "defense" : tr.invokerId === actorId ? "prosecution" : null;
    if (!side) return null;
    const queued = side === "defense" ? tr.queuedDefense : tr.queued;
    const active = t.counts.find((count) => count.status === "open");
    const unanswered = !!tr.awaitingJudgment && tr.accusedId === actorId;
    const judging = unanswered && s.phase !== "over";   // M2b (1.3): the verdict screen offers the two buttons, while there is still a battle to answer in
    const actions = judging ? judgmentActions(t) : tr.over || t.over ? [] : TR.legalPlays(t, side).map((move) => {
      const [label, reason0] = moves[move] || [move, ""];
      const reason = move === "vouch" && t.vouchers?.[0]?.name ? reason0.replace("Your Full Bond", t.vouchers[0].name) : reason0;   // Bonds B6: name who would speak
      const refusal = move === "evidence" && !TR.witnessPool(t, side, active).length ? "No eligible witness for this count." :
        (s.actors[actorId]?.tempo ?? 0) < cost ? `Needs ${cost} AP.` : "";
      return { move, label: `${label} · ${cost} AP`, off: !!refusal, help: refusal || reason };
    });
    const verdict = tr.over && t.verdicts ? {
      counts: t.verdicts.counts.map((v) => ({ count: t.counts.find((c) => c.id === v.count)?.label || v.count, verdict: v.verdict })),
      sentences: unanswered && !judging ? [] : (t.verdicts.sentences || []).map((sentence) => sentence.text).filter(Boolean),   // none was carried out
    } : null;
    const swordPossible = t.magistrate && t.counts.some((k) => k.status !== "struck" && k.status !== "absolved" && k.status !== "restituted" && (k.severity ?? 1) >= (TR.SEV?.serious ?? 2));
    const note = unanswered && !judging ? "The battle ended before you answered. The court counts that as fighting your way out." :   // account/record.js settles it so
      !t.over && swordPossible && t.pleaOpen && side === "defense" ? "Death is on the table. A plea takes it off." : "";   // M2b (1.2): the warning shows only when the Sword is possible
    return { t, playerSide: side, actingSide: queued ? side : null, actors: s.actors, portrait, actions, type: judging ? "trialJudgment" : side === "defense" ? "trialDefend" : "trialPlay", queued: moves[queued]?.[0], verdict, note, judgment: judging || undefined };
  }

  function openLive(host, { view, play, restore }) {
    const dialog = host.ownerDocument.createElement("dialog");
    dialog.className = "cc-court-dialog";
    dialog.setAttribute("aria-label", "Courtroom trial");
    const close = () => {
      dialog.close();
      dialog.remove();
      restore();
    };
    dialog.addEventListener("cancel", (event) => { event.preventDefault(); close(); });
    const update = () => {
      if (!dialog.open) return;
      const vm = view();
      if (!vm) { close(); return; }
      const focused = dialog.querySelector(":focus");
      const index = focused?.dataset.courtMove;
      const transcript = dialog.querySelector("details")?.open;
      dialog.innerHTML = `<header class="cc-court-header"><h2>${vm.verdict ? "Trial verdict" : "Trial"}</h2><button type="button" data-court-back>${vm.verdict ? "Return" : "Back to the battlefield"}</button></header>${render(vm)}`;
      if (transcript && dialog.querySelector("details")) dialog.querySelector("details").open = true;
      const back = dialog.querySelector("[data-court-back]");
      back.onclick = close;
      const buttons = [...dialog.querySelectorAll("[data-court-move]")];
      buttons.forEach((button, i) => button.onclick = () => play(vm.type, vm.actions[i].move));
      (buttons[index]?.disabled === false ? buttons[index] : dialog.querySelector("[data-court-move]:enabled") || back).focus({ preventScroll: true });
    };
    host.append(dialog);
    dialog.showModal();
    update();
    return { update, close, get open() { return dialog.open; } };
  }

  // The Forum can show these even when a shot is waiting for an answer. Show the cost before the choice (R-20261223-108).
  function judgmentActions(t) {
    const option = (move, name, price, help) => ({ move, name, price, help, label: `${name}: ${price}` });
    return [
      option("accept", "Accept judgment", sentenceSummary(t),
        "The charges are settled. Your standing with the law rises, up to clean."),
      option("fight", "Fight your way out", "you are wanted for the rest of this battle, and the charges stay open. Resisting adds a serious charge that can cost you a level and a feat at a later trial.",
        "You avoid the sentence for now. Your standing falls. If you are caught later, you can still face the sentence."),
    ];
  }

  return { render, liveView, openLive, accuseTally, accusePileHelp, judgmentActions };
});
