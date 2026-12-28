import test from "node:test";
import assert from "node:assert/strict";
import {answerText,initialPlanChat,nextIncompletePlanStep,isPlanDraftForParcel,planDraftKey,planQuestions,readPlanDraft,updatePlanAnswer,valueKeys} from "../src/lib/fertilization-chat.ts";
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

test("existing plan resumes at missing fields and preserves earlier values",()=>{
 const v=initialPlanChat({area_ha:2.5,variety:"Catimor",stage:"productive"},{details:{age_months:48,plants_per_ha:3333,fertilization_mode:"chemical",target_yield_qq_ha:25,application_history:"previous"}});
 assert.equal(planQuestions[nextIncompletePlanStep(v)].key,"target_yield_qq_ha");
 const target=updatePlanAnswer(v,"target_yield_qq_ha","30");
 assert.equal(planQuestions[nextIncompletePlanStep(target,8)].key,"application_count");
 assert.equal(target.area_ha,"2.5");assert.equal(target.plants_per_ha,"3333");assert.equal(target.application_history,"previous");
 assert.equal(readPlanDraft(null,v,id,nextIncompletePlanStep(v)).step,7);
});
test("1.9.1 allows official discrete targets and does not retain an unsupported legacy target",()=>{const q=planQuestions.find(q=>q.key==="target_yield_qq_ha");assert.ok(q.options.some(o=>o.value==="30"));assert.ok(!q.options.some(o=>o.value==="25"));const d=initialPlanChat({stage:"productive"},{details:{target_yield_qq_ha:25}});assert.equal(d.target_yield_qq_ha,"");assert.equal(d.application_count,"");assert.equal(d.fertilizer_sources,"[]");});

test("stale legacy wizard cannot skip an earlier missing target",()=>{const old=initialPlanChat({area_ha:2.5,variety:"Catimor",stage:"productive"},{details:{age_months:48,plants_per_ha:3333,fertilization_mode:"chemical",application_history:"previous",application_count:3,fertilizer_sources:["Urea","Super fosfato triple","Cloruro de potasio"],completed_applications:1,applied_fertilizers:[{name:"Urea",kg:20}]}});assert.equal(nextIncompletePlanStep(old),7);const restored=readPlanDraft(JSON.stringify({version:1,step:16,values:old,recordId:id}),old,id,7);assert.equal(restored.step,7);const filled=updatePlanAnswer(restored.values,"target_yield_qq_ha","30");assert.equal(nextIncompletePlanStep(filled),-1);assert.equal(filled.completed_applications,"1");assert.equal(JSON.parse(filled.applied_fertilizers)[0].kg,20);});
