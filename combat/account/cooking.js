"use strict";
// Cooking (Mala, 2026-10-25; docs/cooking-alchemy.md). Ingredients carry tags; a recipe asks for tags, not items, so new food
// art only needs tags. Pure and data-only: the numbers live here, the camp UI and the engine's Cook action call these.
//
//   Where: anyone cooks every recipe between battles (the camp kitchen, from the stash). In battle, everyone can make the
//     `field` recipes (roast one raw thing, steep a tea); cooks (COOKS below) make every recipe there too.
//   Using a consumable costs less AP the better it is (Mala, 2026-10-25: "a well prepared meal should be easy to eat (low AP)
//     same for high quality consumables in general"): food by preparation (raw 30, ready 20, dish 10), anything else by
//     rarity (common 10, uncommon 10, rare 10, legendary 5).
//   Termination: a recipe consumes all of its inputs and makes one item; no output is an input of a recipe that makes what
//     it was made from (tests/cooking.test.mjs walks the recipe graph), and the AI never cooks.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./items-data.js"));
  else root.ConceptCombatCooking = factory(root.ConceptCombatItems);
})(typeof self !== "undefined" ? self : this, function (I) {
  // prep: raw | ready (cooked, packaged, poured) | dish. Tags drive recipes. Items not listed are not food.
  const FOOD = {
    fish: { prep: "raw", tags: ["fish"] }, earOfCorn: { prep: "raw", tags: ["grain"] }, cornKernels: { prep: "raw", tags: ["grain"] },
    orchardApple: { prep: "raw", tags: ["fruit", "sweet"] }, banana: { prep: "raw", tags: ["fruit", "sweet"] },
    hawthornBerry: { prep: "raw", tags: ["fruit"] }, bitterMelon: { prep: "raw", tags: ["fruit", "bitter"] },
    hawthornLeaf: { prep: "raw", tags: ["herb"] }, hawthornFlower: { prep: "raw", tags: ["herb", "flower"] }, blossomBranch: { prep: "raw", tags: ["flower"] },
    lavenderJar: { prep: "raw", tags: ["flower"] }, daisyJar: { prep: "raw", tags: ["flower"] }, wildflowerJar: { prep: "raw", tags: ["flower"] },
    pohiLeaf: { prep: "raw", tags: ["herb", "greens"] }, pohiFlower: { prep: "raw", tags: ["herb", "flower"] }, cupFungus: { prep: "raw", tags: ["fungus"] },
    fishEggs: { prep: "raw", tags: ["sea"] },
    tofu: { prep: "raw", tags: ["tofu"] }, shiitake: { prep: "raw", tags: ["fungus"] }, bokChoy: { prep: "raw", tags: ["greens"] },
    beefSlices: { prep: "raw", tags: ["meat"] }, chiliPepper: { prep: "raw", tags: ["spice"] },
    veganShrimp: { prep: "raw", tags: ["sea"] }, napaCabbage: { prep: "raw", tags: ["greens"] }, noodles: { prep: "raw", tags: ["grain"] },   // ingredient totems T2
    carrot: { prep: "raw", tags: ["greens"] }, tomato: { prep: "raw", tags: ["greens"] }, onion: { prep: "raw", tags: ["greens"] }, stripedPumpkin: { prep: "raw", tags: ["greens"] },   // the herbalist's shelf
    garlicBulb: { prep: "raw", tags: ["spice"] }, spiceFlakes: { prep: "raw", tags: ["spice"] }, brownMushrooms: { prep: "raw", tags: ["fungus"] }, whiteMushroom: { prep: "raw", tags: ["fungus"] },
    roundLeaf: { prep: "raw", tags: ["herb"] }, berrySprig: { prep: "raw", tags: ["herb"] }, driedBerries: { prep: "ready", tags: ["fruit"] },
    cornSkewer: { prep: "ready", tags: ["grain"] }, fishFillet: { prep: "ready", tags: ["fish"] }, seaweedWrap: { prep: "ready", tags: ["sea", "greens"] },
    chipBag: { prep: "ready", tags: ["grain"] }, trailMix: { prep: "ready", tags: ["sweet"] }, jellyCup: { prep: "ready", tags: ["sweet"] },
    herbCup: { prep: "ready", tags: [] }, bobaTea: { prep: "ready", tags: ["sweet"] }, sodaCan: { prep: "ready", tags: ["sweet"] },
    coldBrew: { prep: "ready", tags: [] }, waterBottle: { prep: "ready", tags: ["water"] }, electrolytes: { prep: "ready", tags: ["water"] },
    mapoTofu: { prep: "dish", tags: [] }, hotpot: { prep: "dish", tags: [] }, marketBox: { prep: "dish", tags: [] }, petalTisane: { prep: "dish", tags: [] },
    stadiumBloodyMary: { prep: "dish", tags: [] },   // a ballpark novelty: found or bought, never cooked
    egyptianKoshari: { prep: "dish", tags: [] },
    egyptianFulMedames: { prep: "dish", tags: [] },
    egyptianMahshi: { prep: "dish", tags: [] },
    egyptianLentilSoup: { prep: "dish", tags: [] },
    egyptianBesara: { prep: "dish", tags: [] },
    egyptianRozBilSharia: { prep: "dish", tags: [] },
    egyptianBabaGhanoush: { prep: "dish", tags: [] },
    egyptianTaameya: { prep: "dish", tags: [] },
    egyptianWarakEnab: { prep: "dish", tags: [] },
    egyptianBaladiBread: { prep: "dish", tags: [] },
    egyptianPickledVegetables: { prep: "dish", tags: [] },
    egyptianDukkahOliveOil: { prep: "dish", tags: [] },
    // Trinidad street food (AD2). No tags: a finished dish is never an ingredient by kind; the upgrades (pepper, one more grain) name theirs exactly.
    classicDoubles: { prep: "dish", tags: [] },
    slightPepperDoubles: { prep: "dish", tags: [] },
    plentyPepperDoubles: { prep: "dish", tags: [] },
    cornSoupCup: { prep: "dish", tags: [] },
    heartyCornSoup: { prep: "dish", tags: [] },
    spicyCornSoup: { prep: "dish", tags: [] },
    boiledCornAndPimento: { prep: "dish", tags: [] },
    roastedCornCob: { prep: "dish", tags: [] },
    redSnowCone: { prep: "dish", tags: [] },
    gingerTamarindSnowCone: { prep: "dish", tags: [] },
    rainbowSnowCone: { prep: "dish", tags: [] },
    sweetMilkSnowCone: { prep: "dish", tags: [] },
    kuchelaAndChutney: { prep: "ready", tags: [] },
    pepperAndCoarseSalt: { prep: "ready", tags: [] },
    syrupBottleTrio: { prep: "ready", tags: [] },
    mush: { prep: "ready", tags: [] },   // FX1: the fallback mash — ready (20 AP), never a dish, tags of nothing so it feeds no recipe
  };
  // Plant-tagged for the tea reserve (tea-refinement.md: herb/flower/greens; fungus excluded — mushroom tea is a future hook).
  const PLANT_TAGS = ["herb", "flower", "greens"];
  const rules = {
    eatAp: { raw: 30, ready: 20, dish: 10 },   // AP to eat or drink, by preparation: the better prepared, the quicker to eat
    useAp: { common: 10, uncommon: 10, rare: 10, legendary: 5 },   // AP to use any other consumable, by rarity
    cookAp: { field: 20, full: 35 },            // AP for the Cook action in battle; free at camp
    // Cooks make full recipes in battle (Mala: "Chefs, Hot Pot Berserker, Hedge Witch etc can cook full recipes in battle").
    cooks: { characters: ["hedge_witch", "shaman", "hot_pot_berserker", "chef"], concepts: ["herbal_medicine", "traditional_medicine"] },
    culinaryTraining: { trait: "culinaryTraining", foodApLess: 10, floor: 5 },   // the trait's class-free food buff (useCost)
  };
  // needs: one ingredient per entry, each entry a tag (or "tag|tag"); `from`: an exact item instead (a roast), or a tag where no food
  // has that name ("fish" is both a food and a tag, and there it means the food).
  // field: anyone can make it in battle. teach: where the dish comes from, shown on its card.
  const recipes = {
    grillFish:  { name: "Grill a fish", from: ["fish"], out: "fishFillet", field: true, teach: "Heat firms the flesh and ends raw fish's vivid dreams." },
    roastCorn:  { name: "Roast an ear", from: ["earOfCorn"], out: "cornSkewer", field: true, teach: "Roasted on a skewer, as at any street grill." },
    herbTea:    { name: "Herb tea", needs: ["herb", "water"], out: "herbCup", field: true, teach: "Leaves steeped in water; the oldest medicine is a cup of something warm." },
    steepPetals: { name: "Steep petals", needs: ["flower", "water"], out: "petalTisane", field: true, teach: "Petals steeped in hot water; the garden's answer to a field hurt." },
    trailMix:   { name: "Trail mix", needs: ["grain", "fruit"], out: "trailMix", teach: "Dry grain and fruit that travel well." },
    mapoTofu:   { name: "Mapo tofu", needs: ["tofu", "spice", "meat"], out: "mapoTofu", teach: "Sichuan: soft tofu, chili and a little minced beef; the numbing heat wakes you up." },
    hotpot:     { name: "Hot pot", needs: ["greens", "tofu|fungus", "meat|fish"], out: "hotpot", teach: "A shared pot kept simmering at the table, eaten together across East Asia." },
    egyptianKoshari: { name: "Koshari", needs: ["grain", "spice"], out: "egyptianKoshari", teach: "Cairo street food: lentils, rice and pasta under spiced tomato." },
    egyptianWarakEnab: { name: "Warak enab", needs: ["greens", "grain"], out: "egyptianWarakEnab", teach: "Grape leaves rolled around rice, made by hand for guests." },
    egyptianLentilSoup: { name: "Lentil soup", needs: ["herb", "water", "spice"], out: "egyptianLentilSoup", field: true, teach: "Red lentils simmered with cumin; a winter bowl in Egypt." },
    egyptianBaladiBread: { name: "Baladi bread", needs: ["grain", "water"], out: "egyptianBaladiBread", field: true, teach: "Egypt's whole-wheat flatbread; its name, aish, means life." },
    classicDoubles: { name: "Classic doubles", needs: ["grain", "grain", "spice"], out: "classicDoubles", teach: "Trinidad street food: two fried flatbreads called bara around curried chickpeas, or channa." },
    slightPepperDoubles: { name: "Slight pepper doubles", from: ["classicDoubles", "chiliPepper"], out: "slightPepperDoubles", teach: "Ask a doubles vendor in Trinidad for slight pepper and you get a little pepper sauce." },
    plentyPepperDoubles: { name: "Plenty pepper doubles", from: ["slightPepperDoubles", "chiliPepper"], out: "plentyPepperDoubles", teach: "The same doubles with plenty of pepper sauce, for people who mean it." },
    cornSoupCup: { name: "Corn soup", needs: ["grain", "water", "greens"], out: "cornSoupCup", teach: "Trinidad corn soup: corn and split peas cooked thick with herbs, sold late at night after a party." },
    heartyCornSoup: { name: "Hearty corn soup", from: ["cornSoupCup", "grain"], out: "heartyCornSoup", teach: "A bowl to fill you up: the soup cooked thicker, with flour dumplings simmered in it." },
    spicyCornSoup: { name: "Spicy corn soup", from: ["cornSoupCup", "chiliPepper"], out: "spicyCornSoup", teach: "Corn soup is often cooked with a whole hot pepper, lifted out before it bursts." },
    boiledCornAndPimento: { name: "Boiled corn and pimento", from: ["earOfCorn", "waterBottle", "spiceFlakes"], out: "boiledCornAndPimento", teach: "Trinidad street corn, boiled in seasoned water with mild pimento peppers." },
  };
  const tagsOf = (id) => FOOD[id]?.tags || [];
  const prepOf = (id) => FOOD[id]?.prep || null;
  const isFood = (id) => !!FOOD[id];
  // AP to eat `id`; `fallback` is the engine's utility cost for anything that isn't food.
  // AP to use a consumable: food by preparation, anything else by rarity, and `fallback` for items with neither.
  // Culinary Training (Mala, 2026-11-07; spec claude-ingredient-totems-spec 2b): food costs its holder 10 AP less, never under 5. One function prices
  // both the engine's use action and the battle menu, so the label and the charge agree; callers pass the eating unit.
  const trained = (unit) => (unit?.traits || []).some((t) => (typeof t === "string" ? t : t?.id) === rules.culinaryTraining.trait);
  const ironStomach = (unit) => (unit?.traits || []).some((t) => (typeof t === "string" ? t : t?.id) === "ironStomach");
  const prepOfUnit = (id, unit) => { const p = FOOD[id]?.prep; return ironStomach(unit) && p === "raw" ? "ready" : p; };   // LH4: raw food at the prepared-food AP price; Culinary Training still stacks
  const useCost = (id, fallback, unit = null) => {
    const base = FOOD[id]
      ? Math.max(trained(unit) ? rules.culinaryTraining.floor : 0, rules.eatAp[prepOfUnit(id, unit)] - (trained(unit) ? rules.culinaryTraining.foodApLess : 0))
      : rules.useAp[I?.consumables?.[id]?.rarity] ?? fallback;
    const pr = unit?.perkMods?.ranks?.packrat || 0;
    return pr > 0 ? Math.min(base, Math.max(5, base - 2 * pr)) : base;
  };
  function isCook(unit) {
    if (!unit) return false;
    if (rules.cooks.characters.includes(unit.character)) return true;
    return rules.cooks.concepts.includes(unit.primary) || rules.cooks.concepts.includes(unit.secondary);
  }
  // Which items (indexes into `items`) a recipe would use, or null. Each need takes a different item, first fit wins.
  function match(items, recipeId) {
    const r = recipes[recipeId]; if (!r) return null;
    const used = [];
    for (const need of r.from || r.needs) {
      const ok = r.from ? (id) => id === need || (!FOOD[need] && tagsOf(id).includes(need)) : (id) => need.split("|").some((t) => tagsOf(id).includes(t));
      const i = items.findIndex((id, k) => !used.includes(k) && ok(id));
      if (i < 0) return null;
      used.push(i);
    }
    return used;
  }
  // The recipes `items` can make. inBattle without a cook: field recipes only.
  function available(items, { inBattle = false, cook = false } = {}) {
    return Object.keys(recipes).filter((id) => (!inBattle || cook || recipes[id].field) && match(items, id));
  }
  // FX1 mush (docs/cooking-alchemy.md "Food expansion" #1 + #3): every two ingredients combine when no named
  // recipe matches. First-fit pair order; categorically worse by construction (the mush item is heal-only).
  // Reserve: while the tea refinement is un-unlocked, mush never takes the last plant-tagged ingredient —
  // the pair must leave one plant-tagged item behind. `reserveTeaLeaf` defaults ON (the safe default: the
  // gateway flag is absent until tea-T2 lands it, and absent means un-unlocked).
  function mush(items, { reserveTeaLeaf = true } = {}) {
    const food = items.map((id, k) => ({ id, k })).filter(({ id }) => isFood(id));
    if (food.length < 2) return { ok: false, reason: "Mush needs two ingredients." };
    const plant = (id) => tagsOf(id).some((t) => PLANT_TAGS.includes(t));
    const reserve = reserveTeaLeaf && food.some(({ id }) => plant(id));
    for (let a = 0; a < food.length; a++) for (let b = a + 1; b < food.length; b++) {
      const rest = food.filter((_, k) => k !== a && k !== b);
      if (reserve && !rest.some(({ id }) => plant(id))) continue;
      const used = [food[a].k, food[b].k];
      return { ok: true, out: "mush", used, rest: items.filter((_, k) => !used.includes(k)),
        recipe: { name: "Mush", field: false, teach: "Whatever was in the pot, mashed. Filling, and nothing else." } };
    }
    const spared = food.find(({ id }) => plant(id));
    return { ok: false, reason: `Mush spares the last ${I?.consumables?.[spared.id]?.name || spared.id}: one plant leaf is always kept back.` };   // shown only while the reserve is on; no promise of a rite that is not built yet
  }
  // Cook from a list of ids: { ok, out, used: [indexes], rest: [ids left] } or { ok: false, reason }.
  function cook(items, recipeId, opts = {}) {
    if (recipeId === "mush") return mush(items, opts);
    const r = recipes[recipeId];
    if (!r) return { ok: false, reason: "No such recipe." };
    if (opts.inBattle && !opts.cook && !r.field) return { ok: false, reason: `${r.name} is a full recipe: only a cook can make it mid-battle.` };
    const used = match(items, recipeId);
    if (!used) return { ok: false, reason: `Missing ingredients for ${r.name}.` };
    return { ok: true, out: r.out, used, rest: items.filter((_, k) => !used.includes(k)), recipe: r };
  }
  // Shared by battle resolution and the menu; held/slimed multipliers apply at spendTempo.
  function battleCookAp(actor, recipe, wet = false) {
    const hearth = Math.max(0, actor?.perkMods?.ranks?.hearthCook || 0);
    const override = actor?.passives?.cookApOverride;
    let ap = Math.max(override != null ? 1 : 10, (override ?? rules.cookAp[recipe.field ? "field" : "full"]) - 5 * hearth);
    if (wet && hearth < 2) ap += 10;
    return ap;
  }
  // Between battles: cook from the stash (the ids in the pot), output goes to the stash.
  // The tea reserve sunsets on the tea refinement's gateway flag (docs/cooking-alchemy.md "Food expansion" #3:
  // "gated on the gateway flag; sunsets after unlock"). The flag is `account.refinements.hospitality.unlocked`, written
  // by tea refinement slice T2 (muse-tea-refinement-spec, TEA-REFINEMENT.md section 3). Until T2 lands nothing writes
  // it, so it reads absent and the reserve stays ON (the safe default); the day T2 writes it, the reserve turns off.
  const teaReserveOn = (account) => !(account && account.refinements && account.refinements.hospitality && account.refinements.hospitality.unlocked === true);
  function cookAtCamp(account, potIds, recipeId, { reserveTeaLeaf = teaReserveOn(account) } = {}) {
    const stash = { ...(account.stash || {}) };
    for (const id of potIds) { if (!(stash[id] > 0)) return { ok: false, account, reason: `No ${I.consumables[id]?.name || id} in your stash.` }; stash[id] -= 1; }
    const r = cook(potIds, recipeId, recipeId === "mush" ? { reserveTeaLeaf } : {}); if (!r.ok) return { ...r, account };
    const back = { ...account.stash };
    for (const k of r.used) { const id = potIds[k]; back[id] -= 1; if (!back[id]) delete back[id]; }
    back[r.out] = (back[r.out] || 0) + 1;
    return { ok: true, account: { ...account, stash: back }, out: r.out, used: r.used.map((k) => potIds[k]) };
  }
  return { FOOD, rules, recipes, battleCookAp, tagsOf, prepOf, isFood, useCost, isCook, match, available, cook, cookAtCamp, mush, PLANT_TAGS, teaReserveOn };
});
