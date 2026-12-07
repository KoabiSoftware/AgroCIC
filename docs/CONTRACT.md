# AgroCIC — contrato de integración v1

Este archivo coordina web Next.js, API NestJS, Flutter y Supabase. La guía [API](API.md) documenta el flujo de café y los endpoints que incluyen estado o agregados junto a una colección. Errores Nest {statusCode,message,error}. Base API `http://localhost:4000/v1`. Toda petición salvo health y catálogo requiere `Authorization: Bearer <Supabase access_token>`. Campos snake_case, ids UUID, fechas ISO, cantidades numéricas, ningún porcentaje de precisión inventado.

## Datos y aislamiento
- Una cuenta Supabase Auth; perfil `id,full_name,phone,avatar_path,role,modality,notification_preferences`. Rol farmer por defecto, agronomist/admin sólo por asignación protegida.
- `crop_types`: `id,slug,name,image,active`. Slugs cacao, cafe, maiz, otro. `image` nombre local WebP.
- `crops`: instancia de manejo de una especie en una parcela, `id,owner_id,crop_type_id,name,location_label,area_ha,latitude,longitude,stage,variety,planted_at,photo_path,created_at,archived_at`, y relación `crop_type:crop_types(*)`. `name` es el nombre de parcela, p.ej. Key cacao. Las nuevas altas son de café. La modalidad gratuita permite una parcela activa y conserva los registros heredados. Stage: unknown,nursery,growing,productive,harvest. Sin equivaler falta de datos a mala salud.
- `reports`: `id,crop_id,owner_id,kind,title,notes,observed_at,severity,status,details,photo_paths,created_at`; kind plot,crop,incident,visit; severity unknown,low,medium,high; status saved,review_requested,in_review,reviewed,closed. `details` objeto de observaciones. Los agricultores no pueden autoconfirmar diagnósticos ni editar respuestas profesionales.
- `tasks`: `id,crop_id,owner_id,title,category,due_at,status,notes,created_at`; category observation,fertilization,maintenance,harvest,other; status pending,partial,completed,skipped.
- `activities`: `id,crop_id,owner_id,task_id,category,title,performed_at,status,notes,details,created_at`; status partial,completed,skipped. UUID del cliente sirve para idempotencia offline; jamás confirmar por abrir una guía.
- `plans`: `id,crop_id,owner_id,status,notes,review_notes,soil_analysis_path,details,reviewed_by,reviewed_at,created_at`; status draft,review_requested,approved,changes_requested. Las notas del agricultor y de revisión se conservan por separado. Las ediciones generan versiones de historial y las propuestas del agrónomo quedan pendientes de autorización.
- `reviews`: id,report_id,agronomist_id,summary,recommendations,created_at. `assignments`: crop_id,agronomist_id, creado sólo admin. Agrónomo sólo ve cultivos asignados.
- `courses`: id,slug,title,description,image,published,youtube_url; `lessons`: id,course_id,title,body,position,youtube_url. El enlace es opcional. `lesson_progress` propio; insignias/puntos derivan de hitos verificables, nunca restringen funciones agronómicas.

## Endpoints
- GET /health (público), GET /health/ready.
- GET /catalog/crop-types (público); POST/PATCH /admin/crop-types para admin.
- GET /me, PATCH /me `{full_name?,phone?,notification_preferences?}`. DELETE /me requiere confirmación UI y service role sólo en API.
- GET /crops, POST /crops (campos de cultivo, sin owner_id), GET/PATCH /crops/:id; DELETE archiva.
- GET /crops/:id/summary => `{crop,tasks,reports,activities,information:{completed,total,missing},latest_plan}`.
- GET /crops/:id/reports, POST /crops/:id/reports (UUID `id` opcional para cola offline).
- GET /reports/:id, PATCH /reports/:id (title,notes,severity,details,photo_paths), POST /reports/:id/request-review.
- GET /reports/:id/reviews, GET /reports/:id/guidance => `{source:'rules',status:'unconfirmed',summary,actions:string[],needs_review:boolean}`. Orientación sobre registrar/observar, no diagnóstico ni prescripción.
- GET /crops/:id/tasks, POST /crops/:id/tasks; PATCH /tasks/:id.
- GET /crops/:id/activities, POST /crops/:id/activities (id opcional UUID idempotente, task_id opcional; registrar y actualizar tarea en transacción).
- GET /crops/:id/plans, POST /crops/:id/plans, PATCH /plans/:id, POST /plans/:id/request-review.
- GET /crops/:id/export => CSV adjunto; GET /crops/:id/weather => clima de Open-Meteo sólo con coordenadas, errores explícitos, sin recomendaciones de dosis.
- POST /uploads (multipart field file, crop_id opcional) => `{path,signed_url}`. Imágenes a WebP en servidor con sharp, max10MB. PDF permitido para suelos. Bucket privado `agrocic-media`, rutas `userId/uuid.ext`. GET /uploads/url?path=... da URL firmada con permisos RLS. No URLs públicas permanentes.
- GET /learning/courses, GET /learning/courses/:id => `{...course,lessons:[...]}`; POST /learning/lessons/:id/complete, GET /learning/progress.
- GET /progress => `{points,completed_challenges,total_challenges,challenges:[{id,title,description,completed,points}],badges:[...]}`. Recompensas opcionales, ningún beneficio de precisión.
- GET /notifications, PATCH /notifications/:id/read.
- GET /agronomy/reports, POST /agronomy/reports/:id/reviews `{summary,recommendations:string[]}`, GET /agronomy/plans, POST /agronomy/plans/:id/review `{status:'changes_requested',notes,details?} para registrar una propuesta con historial`.
- GET /admin/users, PATCH /admin/users/:id/role `{role}`, GET/POST/DELETE /admin/assignments, GET/POST/PATCH /admin/courses, GET/POST/PATCH /admin/rules.

## Configuración
API: SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY (o SUPABASE_ANON_KEY), SUPABASE_SERVICE_ROLE_KEY para persistir extracción de análisis y eliminar cuentas, sólo en backend, PORT=4000, CORS_ORIGINS=http://localhost:3000.
Web: NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, NEXT_PUBLIC_API_URL=http://localhost:4000/v1. Auth directa con Supabase, llamadas de dominio vía API. Sin secretos en cliente.
Flutter dart-defines: SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, API_BASE_URL, AUTH_REDIRECT_URL=io.agrocic.app://login-callback/. La configuración faltante muestra una guía; no crea una sesión ficticia.

## Recursos visuales comunes
`assets/images/` contiene los originales WebP del proyecto. Copias idénticas en apps/web/public/images y apps/mobile/assets/images. Nombres: hero-farm.webp, cacao.webp, cafe.webp, maiz.webp, farmer.webp, field-aerial.webp, leaf-report.webp, soil.webp, tools.webp, app-preview.webp, logo-mark.webp, logo-mark-lime.webp. `npm run assets:sync` distribuye los recursos. Iconos UI mediante lucide-react / Material Icons. Landing clara crema, verde bosque, naranja; app oscura carbón, lima #B7F34B, naranja #F07926, textos #F3F6EF.

## Límites y verificación
No Firebase. No imagen de pantalla como interfaz funcional. No botones falsos ni datos de ejemplo mezclados con datos reales. Demo explícita sólo donde útil. Persistencia con Supabase, aislamiento RLS en TODAS las tablas y Storage. Cola offline Flutter vinculada a user_id e idempotente, borrada al salir; sin guardar contraseña/token manualmente. Errores visibles y reintentos. Usar transacciones RPC cuando un cambio afecta varias filas. Documentar acciones no verificables sin proyecto Supabase real.
