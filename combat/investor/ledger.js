"use strict";
// The Investor IV1 (claude-the-investor-spec): Investment Ledger — a stationary owner-side asset actor.
// Growth at the owner's startTurn (after the beat return); Seed Capital / Liquidation / Critical Mass resolve here.
//   ledgerOf(s, ownerId) / makeLedger(s, a, at, H, opts) / closeLedger(s, ledger, H, why)
//   ownerTurnStart(s, a, H)  → accrual / contest / expiry (call after beat return)
//   resolveSeed / resolveLiquidation / resolveCriticalMass(s, a, inst, H)
//   onHit(s, src, tgt, inst, dealt, H)  → Pruning extra capital loss (once per ledger per round)
//   isAsset(u) / card(s, ledger, H) / OPERATIONAL_RANGE
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ConceptCombatInvestorLedger = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const CAPITAL_CAP = 13;
  const OPERATIONAL_RANGE = 3;
  const CONTEST_RANGE = 1;
  const BASE_LF = 12;
  const MARGIN_LF = 20;
  const START_CAPITAL = 4;
  const LONG_HOLD_START = 5;
  const ACCRUALS = 3;
  const EXPIRE_AT_OWNER_TURN = 5; // fifth subsequent owner startTurn after placement
  const LIQUIDATION_BASE = 6;
  const LIQUIDATION_CAP = 19;
  const CRITICAL_NEED = 9;
  const CRITICAL_PER_CAP = 13;

  const isAsset = (u) => !!u && u.kind === "asset";
  const ledgerOf = (s, ownerId) => Object.values(s.actors || {}).find((u) => isAsset(u) && u.ledgerOwner === ownerId && !u.defeated) || null;
  const manhattan = (ax, ay, bx, by) => Math.abs(ax - bx) + Math.abs(ay - by);
  const rateOf = (ledger) => (ledger.slowAccrual ? 0.25 : 0.5);

  function contested(s, owner, ledger, H) {
    const foes = Object.values(s.actors || {}).filter((u) => u && !u.defeated && !isAsset(u) && u.side !== owner.side && !u.notArrived);
    for (const f of foes) {
      if (manhattan(f.x, f.y, ledger.x, ledger.y) > CONTEST_RANGE) continue;
      // Visible to the owner (spec: "no hostile visible to the owner is within 1 of the ledger").
      if (!H?.hasSight || H.hasSight(s, owner.x, owner.y, f.x, f.y)) return f;
    }
    return null;
  }

  function productive(s, owner, ledger, H) {
    if (manhattan(owner.x, owner.y, ledger.x, ledger.y) > OPERATIONAL_RANGE) return { ok: false, reason: "range" };
    const foe = contested(s, owner, ledger, H);
    if (foe) return { ok: false, reason: "contested", foe };
    return { ok: true };
  }

  function accrueOnce(s, owner, ledger, H, { spendTick = true, force = false } = {}) {
    if (!ledger || ledger.defeated) return null;
    if (spendTick && ledger.accrualsLeft <= 0) return null;
    if (!force) {
      const gate = productive(s, owner, ledger, H);
      if (!gate.ok) {
        if (spendTick) ledger.accrualsLeft = Math.max(0, ledger.accrualsLeft - 1);
        ledger.lastProcessedOwnerTurn = owner.ownerTurns;
        H?.log?.(s, { kind: "ledger", event: "missedAccrual", reason: gate.reason, actor: owner.id, target: ledger.id, text: gate.reason === "contested"
          ? `Contested: ${owner.name}'s ledger misses an accrual.`
          : `${owner.name} is out of range of the ledger: accrual spent.`,
          why: ["An opportunity is spent whether or not capital grows."] });
        return { grew: false, reason: gate.reason };
      }
    }
    const before = ledger.capital;
    const next = Math.min(CAPITAL_CAP, before + Math.floor(before * rateOf(ledger)));
    ledger.capital = next;
    if (next > before && !s.preview && owner.snowball?.book === ledger.id) owner.snowball.grew = true;
    if (spendTick) ledger.accrualsLeft = Math.max(0, ledger.accrualsLeft - 1);
    ledger.slowAccrual = false;
    ledger.lastProcessedOwnerTurn = owner.ownerTurns;
    if (next >= CAPITAL_CAP && !ledger.mature) {
      ledger.mature = true;
      H?.log?.(s, { kind: "ledgerMatured", actor: owner.id, target: ledger.id, text: `${owner.name}'s ledger reaches maturity.` });
    }
    H?.log?.(s, { kind: "ledger", event: "accrual", actor: owner.id, target: ledger.id, before, capital: next, text: `${owner.name}'s ledger compounds: capital ${before} → ${next}.`,
      why: ["Each accrual is floor(capital × rate) added, capped at 13."] });
    if (next > before && ledger.productiveSpent && owner.character === "the_investor" && !owner.capitalPreserved && !s.preview) {
      owner.capitalPreserved = true;
      const text = `Capital Preservation. ${owner.name} kept part of the principal after a gift. The balance grew from ${before} to ${next}.`;
      // The observed change teaches a fact. It grants no charge, AP or free Observe action.
      for (const u of Object.values(s.actors)) {
        if (u !== owner && (!H?.Observation?.eligible(u) || !H.hasSight?.(s, u.x, u.y, ledger.x, ledger.y))) continue;
        H?.Observation?.recordFact(s, u, { id: `capitalPreservation:${owner.id}`, kind: "deep", subject: owner.id, text }, "witness");
      }
      H?.log?.(s, { kind: "insight", actor: owner.id, target: ledger.id, insight: "capitalPreservation", text });
    }
    return { grew: true, before, capital: next };
  }

  // Only the hero's current, actually grown ledger counts. A spent but blocked shot earns nothing.
  function spentWell(s, ledger) {
    const progress = s.actors[ledger.ledgerOwner]?.snowball;
    if (!s.preview && progress?.book === ledger.id && progress.grew) progress.spent = true;
  }

  // A lethal hit checks the scenario before H.hit returns. Hold the empty-field loss until we know
  // whether this particular investment actually cost the foe Life Force. A ward can absorb it all.
  function investmentHit(s, ledger, target, hit) {
    const progress = s.actors[ledger.ledgerOwner]?.snowball;
    if (s.preview || progress?.book !== ledger.id || !progress.grew || progress.spent) return hit();
    const before = target.lf;
    progress.resolving = true;
    try { hit(); }
    finally { delete progress.resolving; }
    if (target.lf < before) spentWell(s, ledger);
  }

  function closeLedger(s, ledger, H, why, event = "close") {
    if (!ledger || ledger.defeated) return;
    const remaining = ledger.capital;
    if (event === "pledge") spentWell(s, ledger);   // pledge.resolve has already verified a positive allocation to wounded allies
    ledger.defeated = true; H?.pactLeave?.(s, ledger); // asset leaves without leaving a pact behind
    ledger.lf = 0;
    ledger.capital = 0;
    const owner = s.actors[ledger.ledgerOwner];
    if (owner?.activeLedgerId === ledger.id) owner.activeLedgerId = null;
    H?.log?.(s, { kind: "ledger", event, actor: ledger.ledgerOwner, target: ledger.id, capital: remaining, text: why || `${ledger.name} closes.`, why: ["Capital is discarded with the ledger."] });
  }

  function makeLedger(s, a, at, H, opts = {}) {
    const [x, y] = at;
    const longHold = !!opts.longHold || !!(a.vows || []).some((v) => v.boon === "theLongHold" && (v.on === "investment" || v.on === "technique"));
    const margin = !!opts.marginOfSafety || !!(a.vows || []).some((v) => v.boon === "marginOfSafety" && (v.on === "investment" || v.on === "technique"));
    const patient = Math.max(0, Math.floor(a.perkMods?.ranks?.patientCapital || a.perks?.patientCapital || 0));
    const studied = a.studiedArmed || 0; if (studied) a.studiedArmed = 0;   // IV6: armStudied
    const lf = (margin ? MARGIN_LF : BASE_LF) + 2 * patient + studied;
    const capital = longHold ? LONG_HOLD_START : START_CAPITAL;
    a.ledgerOriginations = (a.ledgerOriginations || 0) + 1;
    const id = `ledger-${a.id}-${a.ledgerOriginations}`;
    const ledger = {
      id, name: `${a.name}'s Investment Ledger`, kind: "asset", tags: ["structure"], structure: true, noXp: true,
      side: a.side, ledgerOwner: a.id, controller: "none", ai: null, sprite: "investment-ledger",
      x, y, size: { w: 1, h: 1 },
      lf, maxLF: lf, pf: 0, maxPF: 0, tempo: 0, tempoCapacity: 0, move: 0, reaction: 0,
      capital, capitalCap: CAPITAL_CAP, accrualsLeft: ACCRUALS,
      placedAtOwnerTurn: a.ownerTurns, expireAtOwnerTurn: a.ownerTurns + EXPIRE_AT_OWNER_TURN,
      lastProcessedOwnerTurn: a.ownerTurns, productiveSpent: false, mature: false, slowAccrual: false,
      pruningRound: -1, longHold, marginOfSafety: margin,
      preservationLeft: [a.primary, a.secondary].includes("preservation") && [a.primary, a.secondary].includes("compound_interest") ? 4 : 0,
      primary: null, secondary: null, learned: [], traits: [], status: {}, conditions: {},
      defeated: false, notArrived: false, ownerTurns: 0,
    };
    s.actors[id] = ledger;
    for (const [book, empty] of [["disclosures", {}], ["knowledge", {}], ["observedAbilities", []]]) if (s[book]) s[book][id] = empty;   // the page reads these for every unit that is not on the player's side
    a.activeLedgerId = id;
    if (s.rules?.scenario?.objective?.snowball && a.id === (s.modeSetup?.hero || "player") && !s.preview)
      a.snowball = { book: id, grew: false, spent: false };
    H?.log?.(s, { kind: "ledger", event: "placement", actor: a.id, target: id, capital, tiles: [[x, y]], text: `${a.name} plants an Investment Ledger at (${x},${y}) with ${capital} capital (${lf} LF).`,
      why: ["One active ledger; two originations a battle. Capital is not ΦF.", ...(studied ? [`Studied first: +${studied} LF.`] : [])] });
    return ledger;
  }

  function ownerTurnStart(s, a, H) {
    if (!a || a.defeated || s.preview || isAsset(a)) return;
    const ledger = ledgerOf(s, a.id);
    if (!ledger) return;
    if (ledger.lastProcessedOwnerTurn === a.ownerTurns) return; // repeated call no-op
    // Expiry at the fifth subsequent owner startTurn
    if (a.ownerTurns >= ledger.expireAtOwnerTurn) {
      closeLedger(s, ledger, H, `${ledger.name} expires at the fifth owner turn.`, "expiry");
      // Return the expiring book to startTurn. Its new debt must survive today's settlement.
      if (a.character === "the_investor" && !a.opportunityCostUsed && !ledger.productiveSpent) return ledger.id;
      return;
    }
    if (ledger.accrualsLeft > 0) accrueOnce(s, a, ledger, H);
  }

  function onOwnerDefeated(s, a, H) {
    const ledger = ledgerOf(s, a.id);
    if (ledger) closeLedger(s, ledger, H, `${a.name} falls: the ledger closes.`);
  }

  function onSideChange(s, a, H) {
    const ledger = ledgerOf(s, a.id);
    if (ledger) closeLedger(s, ledger, H, `${a.name} changes side: the ledger closes.`);
  }

  function spendCapitalGate(a, ledger) {
    if (ledger.longHold && ledger.accrualsLeft > 0) return "The Long Hold forbids spending until three accruals pass.";
    return null;
  }

  function refuse(s, a, act) {
    const id = act?.ability;
    if (id === "seedCapital") {
      if (a.pledgeUsed) return "The Giving Pledge has closed further investment this battle.";
      if (ledgerOf(s, a.id)) return "You already have an active investment.";
      if ((a.ledgerOriginations || 0) >= 2) return "You have exhausted your investment opportunities.";
      return null;
    }
    if (id === "liquidation" || id === "criticalMass") {
      const ledger = ledgerOf(s, a.id);
      if (!ledger) return "You have no investment to liquidate.";
      if (manhattan(a.x, a.y, ledger.x, ledger.y) > OPERATIONAL_RANGE) return "You are outside your investment's operational range.";
      if (id === "criticalMass" && ledger.capital < CRITICAL_NEED) return `Critical Mass needs ${CRITICAL_NEED} capital.`;
      if (id === "criticalMass" && act.target) {
        const [x, y] = act.target;
        if (manhattan(ledger.x, ledger.y, x, y) > 3) return "Critical Mass must be aimed within 3 of the ledger.";
        if (act.targets != null) {
          if (!Array.isArray(act.targets) || act.targets.length < 1 || act.targets.length > 2 || new Set(act.targets).size !== act.targets.length) return "Choose one or two distinct foes.";
          const targets = act.targets.map(id => s.actors[id]);
          if (targets.some(t => !t || t.defeated || t.side === a.side || isAsset(t) || manhattan(t.x, t.y, x, y) > 2) || targets[0].x !== x || targets[0].y !== y) return "Choose eligible foes in the field.";
        }
      }
      return spendCapitalGate(a, ledger);
    }
    return null;
  }

  function resolveSeed(s, a, inst, H) {
    const early = refuse(s, a, { ability: "seedCapital" });
    if (early) return early;
    const [x, y] = inst.tiles?.[0] || inst.aim || [];
    if (x == null || y == null) return "Choose an unoccupied investment site.";
    if (H.actorAt?.(s, x, y) || H.tileAt?.(s, x, y)?.blocksMove) return "Choose an unoccupied investment site.";
    // Vow on cast: The Long Hold / Margin of Safety through the validator.
    let longHold = false, margin = false;
    if (inst.vow?.boon && H.Vows) {
      const bad = H.Vows.validate("investment", inst.vow, a, s.rules?.inspiration, s);
      if (bad) return bad;
      if (!s.preview) {
        if (H.Vows.live(s, a).some((v) => !v.broken)) return `${a.name} already bears a vow: one soul, one promise at a time.`;
        H.Vows.swear(s, a, "investment", inst.vow, H);
      }
      longHold = inst.vow.boon === "theLongHold";
      margin = inst.vow.boon === "marginOfSafety";
    }
    if (s.preview) return null;
    makeLedger(s, a, [x, y], H, { longHold, marginOfSafety: margin });
    return null;
  }

  // The Compounding Ledger (IV6, an item): its bearer finishes a foe's Observe card before their first asset, and that asset is sturdier.
  // Armed at most once a battle: after the first asset there is no "first" left. It needs an asset to pay, so a bearer who cannot make one gets nothing.
  function armStudied(s, a, H) {
    const add = a.passives?.studiedAssetLF || 0; if (!add || a.studiedArmed || a.ledgerOriginations) return;
    a.studiedArmed = add;
    if ([a.primary, a.secondary].includes("compound_interest")) H?.log?.(s, { kind: "ledger", actor: a.id, text: `${a.name} has done the reading: the first Compounding Asset gains ${add} LF.` });
  }

  // R-20261206-80: the first win in a battle The Investor fought in, on any side, leaves the player his Compounding Ledger.
  // relicGrants (account.js) remembers it, so a sold one never comes back. A test, autoplay or practice battle gives nothing.
  function gift(account, state, Loot = null, { test = false, practice = false } = {}) {
    const none = { account, granted: false, lines: [] }, id = "compoundingLedger", had = Array.isArray(account?.relicGrants) ? account.relicGrants : [];
    if (test || practice || !Loot || state?.outcome?.winner !== "player" || had.includes(id)) return none;
    if (!Object.values(state.actors || {}).some((u) => u?.character === "the_investor" && !u.notArrived)) return none;
    const g = Loot.grantCampaignItem(account, id); if (!g.ok) return none;
    return { account: { ...g.account, relicGrants: [...had, id] }, granted: !g.alreadyOwned, lines: g.alreadyOwned ? [] : [`The Investor leaves you his ledger. New gear: ${g.name}.`] };
  }

  function onObserveComplete(s, a, t, H) {
    if (!s || s.preview || !a || !t || t.side === a.side || t.side === "bystander" || t.side === "civilian" || t.category === "bystander") return false;
    armStudied(s, a, H);
    if (a.character !== "the_investor" || a.circleOfCompetenceUsed) return false;
    const builds = typeof module === "object" && module.exports ? require("../classes/class-builds.js") : globalThis.ConceptCombatClassBuilds;
    const bonus = builds?.builds?.[a.character]?.passives?.circle_of_competence?.effect?.liquidationPotency ?? 2;
    a.circleOfCompetenceUsed = true;
    a.circleOfCompetenceBonus = bonus;
    a.circleOfCompetenceTarget = t.id;
    H?.log?.(s, {
      kind: "ledger",
      actor: a.id,
      target: t.id,
      text: `${a.name} maps ${t.name}'s limits (Circle of Competence: +${bonus} potency on the next Liquidation against ${t.name}).`
    });
    return true;
  }

  function resolveLiquidation(s, a, inst, H) {
    const ledger = ledgerOf(s, a.id);
    if (!ledger) return "You have no investment to liquidate.";
    if (manhattan(a.x, a.y, ledger.x, ledger.y) > OPERATIONAL_RANGE) return "You are outside your investment's operational range.";
    const gate = spendCapitalGate(a, ledger);
    if (gate) return gate;
    const capital = ledger.capital;
    const aim = inst.aim || (inst.targets && inst.targets[0] && [inst.targets[0].x, inst.targets[0].y]) || null;
    let hitTargetId = null;
    if (aim && H.line && H.actorAt) {
      const cells = H.line(ledger.x, ledger.y, aim[0], aim[1]) || [[aim[0], aim[1]]];
      for (const [x, y] of cells.slice(1)) {
        if (H.barrierAt && H.barrierAt(s, x, y) && !H.barrierAt(s, x, y).passable) break;
        const cand = H.actorAt(s, x, y);
        if (cand && cand.side !== a.side && !isAsset(cand) && !cand.defeated) { hitTargetId = cand.id; break; }
      }
    } else if (!aim) {
      hitTargetId = typeof inst.targets?.[0] === "string" ? inst.targets[0] : (inst.targets?.[0]?.id || null);
    }
    const bonus = (a.circleOfCompetenceBonus || 0) && (!a.circleOfCompetenceTarget || hitTargetId === a.circleOfCompetenceTarget)
      ? a.circleOfCompetenceBonus : 0;
    const pot = Math.min(LIQUIDATION_CAP, LIQUIDATION_BASE + capital) + bonus;
    // Capital is spent when the technique commits, even if a barrier later blocks the line.
    if (!s.preview) {
      ledger.productiveSpent = true;
      closeLedger(s, ledger, H, `${a.name} liquidates the ledger (${capital} capital → ${pot} base).`, "liquidation");
      if (bonus) {
        a.circleOfCompetenceBonus = 0;
        delete a.circleOfCompetenceTarget;
      }
    }
    inst.potency = pot;
    inst.damageType = inst.damageType || "nigredo";
    inst.originX = ledger.x; inst.originY = ledger.y;
    // Deliver from the ledger tile; Barrier along the line stops the strike (no refund).
    if (!s.preview && aim && H.hit) {
      const blocked = H.barrierAt && (() => {
        // Walk the line; a closed barrier blocks further tiles.
        const cells = H.line?.(ledger.x, ledger.y, aim[0], aim[1]) || [[aim[0], aim[1]]];
        for (const [x, y] of cells.slice(1)) {
          const b = H.barrierAt(s, x, y);
          if (b && !b.passable) return true;
          const t = H.actorAt?.(s, x, y);
          if (t && t.side !== a.side && !isAsset(t) && !t.defeated) {
            investmentHit(s, ledger, t, () => H.hit(s, a, t, { ...inst, name: "Liquidation", ability: "liquidation", concept: "compound_interest", delivery: "line" }, pot, [`Liquidation: ${pot} nigredo.`], { label: "Liquidation", damageType: "nigredo" }));
            return false;
          }
        }
        return false;
      })();
      if (blocked) H.log?.(s, { kind: "miss", actor: a.id, text: `A Barrier stops Liquidation's line; the capital is already spent.` });
    }
    inst.effect = "none";
    const capNote = bonus ? `6 + ${capital} + ${bonus}, cap ${LIQUIDATION_CAP + bonus}` : `6 + ${capital}, cap ${LIQUIDATION_CAP}`;
    H?.log?.(s, { kind: "ledger", actor: a.id, text: `${a.name} liquidates: ${pot} nigredo (${capNote}).`, why: ["Capital is spent at commit; a Barrier does not refund it."] });
    return null;
  }

  function resolveCriticalMass(s, a, inst, H) {
    const ledger = ledgerOf(s, a.id);
    if (!ledger) return "You have no investment to liquidate.";
    if (manhattan(a.x, a.y, ledger.x, ledger.y) > OPERATIONAL_RANGE) return "You are outside your investment's operational range.";
    if (ledger.capital < CRITICAL_NEED) return `Critical Mass needs ${CRITICAL_NEED} capital.`;
    const gate = spendCapitalGate(a, ledger);
    if (gate) return gate;
    const capital = ledger.capital;
    const total = 2 * capital;
    if (!s.preview) {
      ledger.productiveSpent = true;
      closeLedger(s, ledger, H, `${a.name} spends Critical Mass (${capital} capital).`, "criticalMass");
    }
    const targets = (inst.targets || []).map((id) => s.actors[typeof id === "string" ? id : id?.id])
      .filter((t) => t && !t.defeated && t.side !== a.side && !isAsset(t)).slice(0, 2);
    if (!targets.length && inst.aim) {
      const t = H.actorAt?.(s, inst.aim[0], inst.aim[1]);
      if (t && t.side !== a.side && !isAsset(t)) targets.push(t);
    }
    let left = total;
    for (let i = 0; i < targets.length; i++) {
      const share = i === targets.length - 1 ? left : Math.min(CRITICAL_PER_CAP, Math.floor(total / targets.length));
      const pot = Math.min(CRITICAL_PER_CAP, share);
      left -= pot;
      investmentHit(s, ledger, targets[i], () => H.hit(s, a, targets[i], inst, pot, [`Critical Mass: ${pot} of ${total}.`], { label: "Critical Mass", damageType: "nigredo" }));
    }
    inst.effect = "none";
    return null;
  }

  function onHit(s, src, tgt, inst, dealt, H) {
    if (!isAsset(tgt) || tgt.defeated || !dealt || dealt <= 0) return;
    const pruning = src && ((inst?.concepts || []).includes("pruning") || inst?.concept === "pruning");
    if (!pruning) return;
    if (tgt.pruningRound === s.round) return;
    tgt.pruningRound = s.round;
    const before = tgt.capital;
    tgt.capital = Math.max(0, tgt.capital - 2);
    H?.log?.(s, { kind: "ledger", actor: src.id, target: tgt.id, text: `Pruning strips 2 more capital from ${tgt.name} (${before} → ${tgt.capital}).`,
      why: ["Once per ledger per round."] });
  }

  function advanceAccrualNow(s, owner, H) {
    const ledger = ledgerOf(s, owner.id);
    if (!ledger || ledger.accrualsLeft <= 0 || ledger.timingRound === s.round) return null;
    ledger.timingRound = s.round;
    return accrueOnce(s, owner, ledger, H, { spendTick: true });
  }

  function applyConstraint(s, owner, H) {
    const ledger = ledgerOf(s, owner.id);
    if (!ledger) return null;
    ledger.slowAccrual = true;
    H?.log?.(s, { kind: "ledger", actor: owner.id, target: ledger.id, text: `Constraint slows the next accrual on ${ledger.name} to 25%.` });
    return ledger;
  }

  // What the ledger's card says: its state now and what the owner's next turn would add if nothing moves (design section 19).
  function card(s, ledger, H) {
    const owner = s.actors[ledger.ledgerOwner]; if (!owner) return null;
    const gate = productive(s, owner, ledger, H), full = ledger.capital >= CAPITAL_CAP, left = ledger.accrualsLeft;
    const turns = Math.max(0, ledger.expireAtOwnerTurn - owner.ownerTurns), closing = turns <= 1;
    const status = full ? "Mature" : left <= 0 ? "Finished growing" : gate.ok ? "Productive" : gate.reason === "range" ? "Out of Range" : "Contested";
    const next = full || left <= 0 || closing || !gate.ok ? ledger.capital : Math.min(CAPITAL_CAP, ledger.capital + Math.floor(ledger.capital * rateOf(ledger)));
    const outlook = closing ? "It closes at its owner's next turn." : full || left <= 0 ? "" : !gate.ok ? `${status}: the next growth (${Math.round(rateOf(ledger) * 100)}%) is lost if this holds. Capital stays at ${ledger.capital}.` : `Next growth: ${ledger.capital} → ${next} (${Math.round(rateOf(ledger) * 100)}%).`;
    const stage = ledger.lf < ledger.maxLF ? "damaged" : gate.reason === "contested" ? "contested" : full ? "mature"
      : left === ACCRUALS ? "idle" : left === ACCRUALS - 1 ? "accumulation" : "compounding";
    return { status, stage, next, accrualsLeft: left, turns, outlook,
      summary: `${status}${ledger.preservationLeft ? ` · Preservation ${ledger.preservationLeft}` : ""} · capital ${ledger.capital} of ${CAPITAL_CAP} · ${left} growth${left === 1 ? "" : "s"} left · closes in ${turns} of ${owner.name}'s turns` };
  }

  return {
    card, CAPITAL_CAP, OPERATIONAL_RANGE, CONTEST_RANGE, BASE_LF, MARGIN_LF, START_CAPITAL, LONG_HOLD_START,
    LIQUIDATION_BASE, LIQUIDATION_CAP, CRITICAL_NEED, CRITICAL_PER_CAP, ACCRUALS, EXPIRE_AT_OWNER_TURN,
    isAsset, ledgerOf, makeLedger, closeLedger, spentWell, ownerTurnStart, onOwnerDefeated, onSideChange,
    refuse, resolveSeed, resolveLiquidation, resolveCriticalMass, gift, onObserveComplete, onHit, accrueOnce, advanceAccrualNow, applyConstraint,
    productive, contested, spendCapitalGate,
  };
});
