export const observationTitles: Record<string, string> = {
  plot: "Estado de mi parcela",
  crop: "Estado de mi cultivo",
  incident: "Incidencia en mi parcela",
  visit: "Visita sin novedades",
};

export function observationTitle(kind: string, contextualTitle?: string): string {
  return kind === "visit" ? observationTitles.visit : (contextualTitle || observationTitles[kind] || "Incidencia en mi parcela");
}
