import test from "node:test";
import assert from "node:assert/strict";
import {relatedOfficialGuides,generalOfficialGuides,automaticRecommendationMessage} from "../src/lib/automatic-guidance.ts";
const crop={crop_type_id:"coffee",stage:"productive"};
const guide={title:"Roya amarilla",published:true,official_drive_package_id:"official",crop_type_id:"coffee",stages:["productive"],symptoms:"Manchas amarillentas en el envés de las hojas"};
test("only official published guides for relevant crop, stage and reported leaf signal are suggested",()=>{
 const history=[{answers:{leaf_color:"yellowish"}}];
 assert.deepEqual(relatedOfficialGuides([guide,{...guide,published:false},{...guide,official_drive_package_id:null},{...guide,crop_type_id:"cacao"},{...guide,stages:["nursery"]},{...guide,symptoms:"Manchas marrones en frutos"}],crop,history),[guide]);
 assert.deepEqual(relatedOfficialGuides([guide],crop,[]),[]);
});
test("the plan stays saved without a fabricated dose or a required manual review",()=>{
 const message=automaticRecommendationMessage({requires_recalculation:true,farmer_message:"Debe revisar el agronomo"});assert.match(message,/Actualiza los fertilizantes/);assert.match(message,/no necesitas volver a crear/);
 assert.equal(automaticRecommendationMessage({workbook:{},farmer_message:"Disponible"}),"Disponible");
 const issue={code:"own_soil_pending",message:"Tu análisis de suelo ya fue enviado. Espera su validación para calcular las dosis."};assert.equal(automaticRecommendationMessage({requires_recalculation:true,diagnostics:[issue,{code:"official_191_setup",message:"Completa la meta."}]}),issue.message);assert.equal(automaticRecommendationMessage({diagnostics:[{code:"official_191_setup",message:"Completa la meta."}]}),"Completa la meta.");
 assert.equal(automaticRecommendationMessage({requires_recalculation:true,guidance_basis:{message:"Orientación oficial disponible."},diagnostics:[issue]}),"Orientación oficial disponible.");
 assert.deepEqual(generalOfficialGuides([guide,{...guide,published:false},{...guide,official_drive_package_id:null}],crop),[guide]);
});

test("organic pending message wins over regional orientation and previous conventional results",()=>{
 const organic={code:"organic_pending",message:"Tu plan orgánico está guardado."};
 assert.equal(automaticRecommendationMessage({diagnostics:[organic],guidance_basis:{message:"Regional"},saved_plan:{id:"old"},result:{}}),organic.message);
});

test("a regional orientation does not hide the exact missing requirement",()=>{
 const basis={message:"Consulta los rangos observados de la zona."};
 for(const code of ["reference_location_pending","reference_altitude_pending","reference_compatibility_pending","reference_no_match","reference_calculation_blocked"]){
  const issue={code,message:`Motivo preciso: ${code}`};
  assert.equal(automaticRecommendationMessage({diagnostics:[issue],guidance_basis:basis}),issue.message);
  assert.equal(automaticRecommendationMessage({diagnostics:[issue]}),issue.message);
 }
 const setup={code:"official_191_setup",message:"Completa tu meta."};
 assert.equal(automaticRecommendationMessage({diagnostics:[{code:"reference_no_match",message:"No hay muestra."},setup],guidance_basis:basis}),setup.message);
});
