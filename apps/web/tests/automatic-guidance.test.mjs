import test from "node:test";
import assert from "node:assert/strict";
import {relatedOfficialGuides,automaticRecommendationMessage} from "../src/lib/automatic-guidance.ts";
const crop={crop_type_id:"coffee",stage:"productive"};
const guide={title:"Roya amarilla",published:true,official_drive_package_id:"official",crop_type_id:"coffee",stages:["productive"],symptoms:"Manchas amarillentas en el envés de las hojas"};
test("only official published guides for relevant crop, stage and reported leaf signal are suggested",()=>{
 const history=[{answers:{leaf_color:"yellowish"}}];
 assert.deepEqual(relatedOfficialGuides([guide,{...guide,published:false},{...guide,official_drive_package_id:null},{...guide,crop_type_id:"cacao"},{...guide,stages:["nursery"]},{...guide,symptoms:"Manchas marrones en frutos"}],crop,history),[guide]);
 assert.deepEqual(relatedOfficialGuides([guide],crop,[]),[]);
});
test("the plan stays saved without a fabricated dose or a required manual review",()=>{
 const message=automaticRecommendationMessage({requires_recalculation:true,farmer_message:"Debe revisar el agronomo"});assert.match(message,/fórmula oficial/);assert.match(message,/no necesitas enviar/);
 assert.equal(automaticRecommendationMessage({workbook:{},farmer_message:"Disponible"}),"Disponible");
});
