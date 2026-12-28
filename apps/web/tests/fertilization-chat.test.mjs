import test from "node:test";
import assert from "node:assert/strict";
import {answerText,initialPlanChat,isPlanDraftForParcel,planDraftKey,planQuestions,readPlanDraft,updatePlanAnswer,valueKeys} from "../src/lib/fertilization-chat.ts";
const id="c30fa70d-19c7-412c-8943-f553eea7849a";
test("guided conversation covers all fields in the existing fertilization setup",()=>{
  assert.deepEqual(valueKeys,["area_ha","variety","age","terrain","stage","fertilization_mode","plants_per_ha","target_yield_qq_ha","transplanted_on","application_history","last_application","last_preflowering_on","goal","notes","application_count","fertilizer_sources","applied_fertilizers","age_unit","stage_questionnaire_id","completed_applications"]);
  assert.equal(planQuestions.length,17);
});
test("existing parcel and plan data prefill without inventing missing values",()=>{
  const v=initialPlanChat({area_ha:2.5,variety:"Catimor",stage:"productive"},{details:{age_months:48,plants_per_ha:3333}});
  assert.equal(v.area_ha,"2.5");assert.equal(v.age,"4");assert.equal(v.age_unit,"years");assert.equal(v.plants_per_ha,"3333");
  assert.equal(v.transplanted_on,"");assert.equal(v.target_yield_qq_ha,"");assert.equal(v.fertilization_mode,"");
  assert.equal(answerText(planQuestions.find(q=>q.key==="stage"),v),"Productivo");
});
test("local draft resumes exact answers and step, with stable submission ID",()=>{
  const defaults=initialPlanChat({stage:"productive"});
  const values=updatePlanAnswer(defaults,"area_ha","2.5");
  const d=readPlanDraft(JSON.stringify({version:1,step:1,values,recordId:id}),defaults,"new");
  assert.equal(d.step,1);assert.equal(d.values.area_ha,"2.5");assert.equal(d.recordId,id);
  assert.equal(readPlanDraft("{bad",defaults,id).step,0);
  assert.equal(readPlanDraft(JSON.stringify({version:1,step:999,values}),defaults,id).step,0);
});
test("stage change removes previously approved questionnaire link instead of fabricating a result",()=>{
  let v=initialPlanChat({stage:"productive"},{details:{stage_questionnaire_id:id}});
  assert.equal(updatePlanAnswer(v,"stage","productive").stage_questionnaire_id,id);
  assert.equal(updatePlanAnswer(v,"stage","unknown").stage_questionnaire_id,"");
});
test("draft storage is separated by user and parcel",()=>{
  const key=planDraftKey("farmer-a","parcel-a","new");
  assert.notEqual(key,planDraftKey("farmer-b","parcel-a","new"));
  assert.notEqual(key,planDraftKey("farmer-a","parcel-b","new"));
  assert.ok(isPlanDraftForParcel(key,"farmer-a","parcel-a"));
  assert.ok(!isPlanDraftForParcel(key,"farmer-b","parcel-a"));
});

test("1.9.1 allows official discrete targets and does not retain an unsupported legacy target",()=>{const q=planQuestions.find(q=>q.key==="target_yield_qq_ha");assert.ok(q.options.some(o=>o.value==="30"));assert.ok(!q.options.some(o=>o.value==="25"));const d=initialPlanChat({stage:"productive"},{details:{target_yield_qq_ha:25}});assert.equal(d.target_yield_qq_ha,"");assert.equal(d.application_count,"");assert.equal(d.fertilizer_sources,"[]");});
