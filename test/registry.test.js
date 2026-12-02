import test from "node:test";
import assert from "node:assert/strict";
import { categories, tools } from "../src/shared/toolRegistry.js";

test("registry contains sixteen registered tools in valid categories", () => {
  assert.equal(tools.length, 16); assert.equal(new Set(tools.map(tool => tool.id)).size, 16);
  assert.ok(tools.every(tool => categories.some(category => category.id === tool.category)));
  assert.deepEqual(tools.filter(tool => tool.status === "available").map(tool => tool.id), ["real-players", "roster-generator", "nil-toggle", "jersey-renumber", "jersey-no-duplicates", "commentary-id", "player-dna", "equipment-quickstart", "freshman-equipment", "equipment-patcher", "equipment-mapper", "equipment-reset", "team-boost", "dealbreaker-fixer", "automatic-force-win"]);
});

test("every registered tool declares active-save compatibility without separate versioning", () => {
  assert.ok(tools.every(tool => tool.input?.mode && typeof tool.input.required === "boolean" && !Object.hasOwn(tool, "version")));
});

test("Real Players targets Dynasty saves and Equipment Reset has a distinct icon", () => {
  assert.deepEqual(tools.find(tool => tool.id === "real-players").input.accepted, ["dynasty"]);
  const equipmentReset = tools.find(tool => tool.id === "equipment-reset");
  assert.equal(tools.filter(tool => tool.icon === equipmentReset.icon).length, 1);
});
