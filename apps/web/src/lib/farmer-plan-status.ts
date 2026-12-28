/** Farmer-facing labels do not change the persisted review state or imply a calculated dose. */
export function farmerPlanStatus(status:string):{title:string;next:string}{
  switch(status){
    case "draft":return {title:"Datos guardados",next:"Puedes solicitar la revisión desde Ver mi plan."};
    case "review_requested":return {title:"Enviado a revisión",next:"El equipo técnico revisará tu plan."};
    case "in_review":return {title:"En revisión",next:"El equipo técnico está revisando tu plan."};
    case "approved":return {title:"Plan aprobado",next:"Consulta tu plan y sus indicaciones."};
    case "changes_requested":return {title:"Requiere ajustes",next:"Revisa las observaciones y actualiza tus datos."};
    default:return {title:"Plan registrado",next:"Consulta el plan para conocer su estado."};
  }
}
