export type Row = Record<string, any>;
export interface Profile {
  id: string;
  full_name: string;
  phone?: string;
  avatar_path?: string;
  avatar_url?: string | null;
  modality?: "free" | "premium";
  premium_assignment_id?: string | null;
  premium_from?: string | null;
  premium_until?: string | null;
  role: "farmer" | "agronomist" | "admin";
  notification_preferences?: Record<string, boolean>;
}
export interface CropType {
  id: string;
  slug: string;
  name: string;
  image: string;
  active: boolean;
}
export interface Crop {
  id: string;
  name: string;
  crop_type_id: string;
  crop_type?: CropType;
  location_label?: string;
  area_ha?: number;
  latitude?: number;
  longitude?: number;
  stage: string;
  variety?: string;
  planted_at?: string;
  information?: { completed: number; total: number; missing: string[] };
  latest_plan?: Row | null;
  created_at: string;
}
export const labels: Record<string, string> = {
  unknown: "Por confirmar",
  nursery: "Vivero",
  growing: "Crecimiento",
  productive: "Productivo",
  harvest: "Cosecha",
  saved: "Registrado",
  review_requested: "Revisión solicitada",
  in_review: "En revisión",
  reviewed: "Revisado",
  closed: "Cerrado",
  pending: "Pendiente",
  partial: "Parcial",
  completed: "Completado",
  skipped: "No realizado",
  draft: "Borrador",
  approved: "Aprobado",
  changes_requested: "Cambios solicitados",
  observation: "Observación",
  fertilization: "Fertilización",
  maintenance: "Mantenimiento",
  other: "Otra labor",
  plot: "Parcela",
  crop: "Cultivo",
  incident: "Incidente",
  visit: "Visita",
  low: "Baja",
  medium: "Media",
  high: "Alta",
  farmer: "Agricultor",
  agronomist: "Agrónomo",
  admin: "Administrador",
};
export const label = (key: string) => labels[key] ?? key;
export const date = (value?: string) =>
  value
    ? new Intl.DateTimeFormat("es-PE", {
        day: "numeric",
        month: "short",
        year: "numeric",
      }).format(new Date(value))
    : "Sin fecha";
export const cropImage = (crop?: Crop) =>
  "/images/" +
  (crop?.crop_type?.image ||
    (
      { cacao: "cacao.webp", cafe: "cafe.webp", maiz: "maiz.webp" } as Record<
        string,
        string
      >
    )[crop?.crop_type?.slug || ""] ||
    "hero-farm.webp");
