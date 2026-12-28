// Field signals are not diagnoses. Only the supplied published guide is displayed.
type Row=Record<string,any>;
export function relatedOfficialGuides(entries:Row[],crop:Row,history:Row[]):Row[]{
 const yellow=history.some(row=>row.answers?.leaf_color==="yellowish"||row.answers?.symptom==="yellowing");
 const spots=history.some(row=>["spots","leaf_spots"].includes(row.answers?.symptom));
 if(!yellow&&!spots)return [];
 return entries.filter(entry=>entry.published&&entry.official_drive_package_id&&entry.crop_type_id===crop.crop_type_id&&Array.isArray(entry.stages)&&entry.stages.includes(crop.stage)&&/hojas/i.test(entry.symptoms||"")&&((yellow&&/amarill/i.test(entry.symptoms||""))||(spots&&/manchas/i.test(entry.symptoms||"")))).slice(0,3);
}
export function automaticRecommendationMessage(calculation:Row){
 if(calculation.workbook||calculation.saved_plan&&calculation.result)return calculation.farmer_message||"Tu recomendación está disponible.";
 const codes=new Set((calculation.diagnostics??[]).map((r:Row)=>r.code));
 if(codes.has("official_191_required"))return calculation.farmer_message||"Completa los datos necesarios para calcular tu plan.";
 if(calculation.requires_recalculation||codes.has("recalculation_not_configured"))return "Aún no hay una fórmula oficial operativa para recalcular las dosis considerando tus aplicaciones anteriores. Tus datos se conservan; no necesitas enviar el plan a revisión.";
 if(codes.has("method_unpublished")||codes.has("own_pending")||codes.has("reference_criteria_pending"))return "Tus datos ya están guardados. Todavía no hay un cálculo oficial de dosis disponible para estas condiciones. No debes enviar el plan a revisión.";
 if(codes.has("reference_location_pending"))return "Ubica tu parcela para consultar las referencias oficiales de suelo de tu zona.";
 if(codes.has("reference_altitude_pending")||codes.has("reference_no_match")||codes.has("weak_reference_no_dose"))return "Aún no se dispone de una referencia de suelo adecuada para calcular cantidades. Puedes adjuntar tu análisis de suelo si lo tienes; tu plan ya está guardado.";
 return calculation.farmer_message||"La recomendación de dosis todavía no está disponible. Tus datos se conservan.";
}
