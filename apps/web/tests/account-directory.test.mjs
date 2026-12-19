import test from "node:test";
import assert from "node:assert/strict";
import { readDirectory, selectAccount } from "../src/lib/account-directory.ts";

const account = (id, role, slot) => ({ id, name: id, email: id + "@example.org", role, slot });
const admin = account("a", "admin", "default");
const farmer = account("b", "farmer", "124fe7f3-50aa-48ce-a7ea-72df4104dc49");
const agronomist = account("c", "agronomist", "124fe7f3-50aa-48ce-a7ea-72df4104dc50");

test("switching between three logins preserves the other sessions without duplicates", () => {
  const first = selectAccount(readDirectory(null), admin, farmer);
  const second = selectAccount(readDirectory(JSON.stringify(first)), farmer, agronomist);
  assert.deepEqual(second.others, [farmer, admin]);
  const back = selectAccount(second, agronomist, admin);
  assert.deepEqual(back, { slot: "default", owner: "a", others: [agronomist, farmer] });
});

test("reauthentication replaces an expired slot and stale tabs cannot switch users", () => {
  const directory = selectAccount(readDirectory(null), admin, farmer);
  assert.throws(() => selectAccount(directory, admin, agronomist));
  assert.throws(() => selectAccount(directory, farmer, farmer));
  const replacement = { ...admin, slot: agronomist.slot };
  assert.deepEqual(selectAccount(directory, farmer, replacement).others, [farmer]);
});

test("malformed storage and duplicate references cannot target the current session", () => {
  assert.deepEqual(readDirectory("{"), readDirectory(null));
  const directory = { slot: farmer.slot, owner: farmer.id, others: [
    farmer, { ...admin, slot: farmer.slot }, { ...admin, slot: "unrelated-key" }, admin,
  ] };
  assert.deepEqual(readDirectory(JSON.stringify(directory)).others, [admin]);
});
