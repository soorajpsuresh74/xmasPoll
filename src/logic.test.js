import test from "node:test";
import assert from "node:assert";
import { readFileSync } from "node:fs";
import { makeAssignment, hashPin, verifyPin } from "./logic.js";
const people = JSON.parse(readFileSync(new URL("./people.json", import.meta.url), "utf8"));

test("assignment: no self, no repeated receivers, everyone covered", () => {
  for (let n = 0; n < 500; n++) {
    const a = makeAssignment(people);
    assert.deepStrictEqual(Object.keys(a), people);
    assert.deepStrictEqual(Object.values(a).sort(), [...people].sort());
    for (const g of people) assert.notStrictEqual(a[g], g);
  }
});
test("pin hashing", async () => {
  const h = await hashPin("1234");
  assert.ok(await verifyPin("1234", h));
  assert.ok(!(await verifyPin("4321", h)));
});
