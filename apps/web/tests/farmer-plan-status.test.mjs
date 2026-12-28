import test from "node:test";
import assert from "node:assert/strict";
import {farmerPlanStatus} from "../src/lib/farmer-plan-status.ts";
test("draft is presented as saved data without implying review or approval",()=>{
  const status=farmerPlanStatus("draft");
  assert.equal(status.title,"Datos guardados");
  assert.match(status.next,/automática/);
});
test("only the actual review state is represented",()=>{
  assert.equal(farmerPlanStatus("review_requested").title,"Enviado a revisión");
  assert.equal(farmerPlanStatus("in_review").title,"En revisión");
  assert.equal(farmerPlanStatus("approved").title,"Plan aprobado");
  assert.equal(farmerPlanStatus("changes_requested").title,"Requiere ajustes");
});
