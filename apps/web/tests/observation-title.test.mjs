import test from "node:test";
import assert from "node:assert/strict";
import { observationTitle } from "../src/lib/observation-title.ts";

test("observations have fixed category titles", () => {
  assert.equal(observationTitle("plot"), "Estado de mi parcela");
  assert.equal(observationTitle("crop"), "Estado de mi cultivo");
  assert.equal(observationTitle("incident"), "Incidencia en mi parcela");
  assert.equal(observationTitle("visit"), "Visita sin novedades");
});

test("guide and follow-up titles preserve system context, but visit is fixed", () => {
  assert.equal(observationTitle("incident", "Roya"), "Roya");
  assert.equal(observationTitle("crop", "Seguimiento"), "Seguimiento");
  assert.equal(observationTitle("visit", "Roya"), "Visita sin novedades");
});
