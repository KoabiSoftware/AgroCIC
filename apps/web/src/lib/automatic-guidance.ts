// Field signals are not diagnoses. Only the supplied published guide is displayed.
type Row=Record<string,any>;
export function relatedOfficialGuides(entries:Row[],crop:Row,history:Row[]):Row[]{
 const yellow=history.some(row=>row.answers?.leaf_color==="yellowish"||row.answers?.symptom==="yellowing");
 const spots=history.some(row=>["spots","leaf_spots"].includes(row.answers?.symptom));
 if(!yellow&&!spots)return [];
 return entries.filter(entry=>entry.published&&entry.official_drive_package_id&&entry.crop_type_id===crop.crop_type_id&&Array.isArray(entry.stages)&&entry.stages.includes(crop.stage)&&/hojas/i.test(entry.symptoms||"")&&((yellow&&/amarill/i.test(entry.symptoms||""))||(spots&&/manchas/i.test(entry.symptoms||"")))).slice(0,3);
}
export function generalOfficialGuides(entries:Row[],crop:Row):Row[]{
 return entries.filter(entry=>entry.published&&entry.official_drive_package_id&&entry.crop_type_id===crop.crop_type_id&&Array.isArray(entry.stages)&&entry.stages.includes(crop.stage)).slice(0,3);
}
export function automaticRecommendationMessage(calculation:Row){
 const organic=(calculation.diagnostics??[]).find((r:Row)=>r.code==='organic_pending');
 if(organic)return organic.message;
 if(calculation.workbook||calculation.saved_plan&&calculation.result)return calculation.farmer_message||"Tu recomendación está disponible.";
 const codes=new Set((calculation.diagnostics??[]).map((r:Row)=>r.code));
 const soilIssue=(calculation.diagnostics??[]).find((r:Row)=>["own_soil_pending","own_soil_draft","own_soil_required"].includes(r.code));
 const regionalBlock=(calculation.diagnostics??[]).find((r:Row)=>["reference_calculation_blocked","reference_location_pending","reference_altitude_pending","reference_compatibility_pending","reference_no_match"].includes(r.code)&&typeof r.message==="string"&&r.message.trim());
 if(calculation.guidance_basis){const setup=(calculation.diagnostics??[]).find((r:Row)=>r.code==='official_191_setup');return setup?.message??regionalBlock?.message??calculation.guidance_basis.message;}
 if(soilIssue)return soilIssue.message;
 const setup=(calculation.diagnostics??[]).find((r:Row)=>r.code==="official_191_setup");
 if(setup)return setup.message;
 if(regionalBlock)return regionalBlock.message;
 if(codes.has("official_191_required"))return calculation.farmer_message||"Completa los datos necesarios para calcular tu plan.";
 if(calculation.requires_recalculation||codes.has("recalculation_not_configured"))return "Actualiza los fertilizantes y cantidades que ya aplicaste. Tus datos se conservan; no necesitas volver a crear tu plan.";
 if(codes.has("method_unpublished")||codes.has("own_pending")||codes.has("reference_criteria_pending"))return "Tus datos ya están guardados. Todavía no hay un cálculo oficial de dosis disponible para estas condiciones. No debes enviar el plan a revisión.";
 if(codes.has("reference_location_pending"))return "Ubica tu parcela para consultar las referencias oficiales de suelo de tu zona.";
 if(codes.has("reference_altitude_pending")||codes.has("reference_no_match")||codes.has("weak_reference_no_dose"))return "Aún no se dispone de una referencia de suelo adecuada para calcular cantidades. Puedes adjuntar tu análisis de suelo si lo tienes; tu plan ya está guardado.";
 return calculation.farmer_message||"La recomendación de dosis todavía no está disponible. Tus datos se conservan.";
}
