"use strict";
// Plain battle state and a per-engine index of pair-gated abilities (loop 1a27c690f5f).
// Charge and civilians install first. Actions and later parts can then capture H.clone.
(function (root, install) {
  if (typeof module === "object" && module.exports) module.exports = install;
  else (root.ConceptCombatEngineParts = root.ConceptCombatEngineParts || {}).fastClone = install;
})(typeof self !== "undefined" ? self : this, function install(H) {
  // Plain state is copied once. Observe a serializer at the property it belongs
  // to, in key order. Starting the whole walk over would call earlier getters twice.
  function copy(value, key, parents) {
    if (value !== null && (typeof value === "object" || typeof value === "function" || typeof value === "bigint")) {
      const serialize = value.toJSON;
      if (typeof serialize === "function") value = serialize.call(value, String(key));
      if (value !== null && typeof value === "object" && !Array.isArray(value) && Object.getPrototypeOf(value) !== Object.prototype) {
        if (value instanceof Number) value = +value;
        else if (value instanceof String) value = String(value);
        else if (value instanceof Boolean) value = Boolean.prototype.valueOf.call(value);
        else if (value instanceof BigInt) value = BigInt.prototype.valueOf.call(value);
        else if (JSON.isRawJSON?.(value)) value = JSON.parse(value.rawJSON);
      }
    }
    if (typeof value === "bigint") throw new TypeError("Do not know how to serialize a BigInt");
    if (typeof value === "number") return Number.isFinite(value) ? value || 0 : null;
    if (value === null || typeof value === "boolean" || typeof value === "string") return value;
    if (typeof value !== "object") return undefined;
    if (parents.includes(value)) throw new TypeError("Converting circular structure to JSON");
    parents.push(value);
    let out;
    if (Array.isArray(value)) {
      out = new Array(value.length);
      for (let i = 0; i < out.length; i++) {
        const child = copy(value[i], i, parents);
        out[i] = child === undefined ? null : child;
      }
    } else {
      out = {};
      for (const name of Object.keys(value)) {
        const child = copy(value[name], name, parents);
        if (child === undefined) continue;
        if (name === "__proto__") {  // JSON.parse creates an own data property
          Object.defineProperty(out, name, { value: child, writable: true, enumerable: true, configurable: true });
        } else out[name] = child;
      }
    }
    parents.pop();
    return out;
  }
  function clone(value) {
    const out = copy(value, "", []);
    if (out === undefined) throw new SyntaxError("Not a JSON value");
    return out;
  }

  // Content can be edited after engine creation (e.g. Workshop). Check membership
  // and identity in enumeration order, including same-count swaps. The usual path
  // allocates no [id, def] pairs. Readers test the current def.pairs themselves.
  let entries = [];
  function pairDefs() {
    const defs = H.C.abilities;
    let n = 0, next;
    for (const id of Object.keys(defs)) {
      const def = defs[id];
      if (!def.pairs) continue;
      if (!next && (entries[n]?.[0] !== id || entries[n][1] !== def)) next = entries.slice(0, n);
      if (next) next.push([id, def]);
      n++;
    }
    if (next) entries = next;
    else if (n !== entries.length) entries = entries.slice(0, n);
    return entries;
  }
  return { clone, pairDefs };
});
