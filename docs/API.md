# API y Supabase de AgroCIC

## Ubicación de parcelas y acceso web a la API

`GET /geography/parcel-location?latitude=…&longitude=…` valida el punto WGS84 y devuelve la localidad sugerida o `null` si está fuera de la cartografía. Usa los límites censales referenciales del INEI publicados por SERFOR en la capa distrital 2024. El catálogo contiene 1892 distritos y se distribuye con NestJS. Las coordenadas del dispositivo se mantienen para marcar el punto y el titular puede editar el nombre antes de guardarlo. [Capa distrital del INEI publicada por SERFOR](https://geo.serfor.gob.pe/geoservicios/rest/services/Visor/Limites_Politicos_Administrativos/MapServer/2)

Next.js reenvía las consultas de la web desde `/agrocic-api` hacia el servicio NestJS. Configura `AGROCIC_API_URL` en el servidor si el destino interno difiere de `NEXT_PUBLIC_API_URL`. En una instalación existente se acepta `NEXT_PUBLIC_API_URL` como destino. La app móvil usa su configuración de API directamente. Los resultados web recientes se reutilizan en memoria por sesión y rol. Se vuelven a consultar al cambiar el estado de un módulo o reconectar, y un error de autorización invalida la entrada.

## Dashboard profesional y carga de recursos

`GET /agronomy/dashboard` devuelve contadores y series de seis meses con los permisos de la sesión. Para agronomía, los reportes y análisis de gestión se limitan a las parcelas activas asignadas. Para administración, los análisis incluyen los registros sin parcela y se añade el total de cuentas activas. `account_dashboard()` agrega los contadores de **Mi campo** con el identificador del propietario de la sesión. `professional_dashboard_revision` avisa por Realtime a las cuentas autorizadas. El navegador actualiza la consulta al recuperar la conexión.

`POST /me/modality/free` cambia la modalidad de la cuenta activa. La migración `202612060006_account_dashboard_and_free_plan.sql` aplica el mismo bloqueo de fila que usa el registro de parcelas, comprueba el cupo vigente y registra un único evento de auditoría por cambio. Las cuentas activas de los tres roles pueden registrar y trabajar sus propias parcelas. Los alcances de gestión continúan definidos por el rol y sus asignaciones. El enlace a Premium abre la página de disponibilidad de la futura pasarela.

`PATCH /admin/users/:id/plan` recibe `plan` y, para `premium`, `from` y `until` en formato `AAAA-MM-DD`. La migración `202612060007_timed_account_plans.sql` calcula la modalidad efectiva en la API y en las comprobaciones de base de datos usando la hora de Perú. Guarda auditoría y una notificación privada en la misma operación. `GET /me/premium-notice/:assignment` devuelve el aviso pendiente de la cuenta y `PATCH /notifications/:id/read` lo marca como leído. Web y Flutter reciben el cambio por Realtime. Los avatares privados ya viajan firmados en `GET /me` y `GET /admin/users`. El backend reutiliza las firmas durante su periodo de validez.

La migración `202612060005_professional_dashboard.sql` añade también `soil_overview(filters)`. El endpoint de resumen existente delega las agregaciones a esta función y conserva el alcance RLS, los filtros y los datos para el mapa. Al abrir el resumen, la web consulta los indicadores sin descargar hasta su uso el catálogo de localidades o el listado de muestras. Los avatares de `GET /admin/users` se firman en el backend para archivos privados de perfil verificados.

`POST /admin/course-resources/upload` y `POST /admin/course-resources/:id/upload` aceptan `name` y `file` en `multipart/form-data`. La API abre JPEG, PNG y WebP de hasta 8 MB, les quita los metadatos mediante la conversión a WebP y los guarda en `agrocic-landing`. Estas imágenes son recursos de portada visibles en el sitio o en las capacitaciones.

## Portada, mantenimiento y descarga de Android

La web y Flutter consultan el registro público `landing_settings` y se actualizan con Supabase Realtime. La API responde `503 PLATFORM_MAINTENANCE` para las operaciones de campo durante una pausa. Administración conserva el acceso para reactivarla. La portada informativa sigue disponible con el mensaje configurado.

- `GET/PATCH /admin/platform` consulta y guarda el estado de mantenimiento, la URL pública HTTPS y la publicación del APK. La publicación requiere seleccionar un APK verificado.
- `POST /admin/platform/images/:slot` recibe JPEG, PNG o WebP por `multipart/form-data` en `file` y guarda la versión WebP. `PATCH /admin/platform/images/:slot` admite `resource_id` o `reset: true`.
- `POST /admin/platform/android` recibe `file` por `multipart/form-data`, hasta 50 MB. Java y Android Build Tools verifican manifiesto, certificado y código de versión. `ANDROID_SIGNER_SHA256` en `apps/api/.env` debe corresponder a la app que se actualizará. Para un servidor con herramientas en otra ruta, configura `ANDROID_AAPT_PATH` y `ANDROID_APKSIGNER_JAR`.
- `GET /platform/android/download` devuelve 404 mientras la descarga está oculta. Cuando está habilitada, redirige a una URL firmada de corta duración con nombre de archivo de descarga. El APK permanece privado en Storage hasta la solicitud.
- Cuando se publica una versión habilitada, NestJS intenta notificar al tema Android `agrocic_android_releases`. Con `AGROCIC_FCM_SERVICE_ACCOUNT_FILE` en `apps/api/.env` se autoriza la cuenta de servicio. `POST /admin/platform/android/push` permite el reintento desde el panel. La app necesita los valores públicos Android de Firebase en su configuración Flutter y el permiso de notificaciones. En primer plano, el aviso se alimenta de Realtime y compara el código publicado con el instalado.

## Cuentas administrativas

`GET /admin/users` devuelve la lista de cuentas habilitadas o pausadas, con su correo de acceso. `POST /admin/users` crea la identidad y elige el rol mediante el SDK de Supabase Auth desde el backend. `PATCH /admin/users/:id` edita nombre, teléfono y rol. `PATCH /admin/users/:id/status` acepta `paused` o `active`. `DELETE /admin/users/:id` retira el acceso y la cuenta del listado, conservando los registros asociados. La administración recibe `admin_accounts_revision` por Realtime y consulta la lista autorizada. La migración `202612060002_admin_accounts.sql` protege las cuentas pausadas ante sesiones anteriores y garantiza al menos un administrador activo.

## Capacitaciones y recursos

`GET /learning/courses/:id` devuelve el video, la portada y el estado personal de visualización. El reproductor envía avances periódicos a `POST /learning/courses/:id/watch`. El servidor compara posición, tiempo transcurrido y tramo visto. `POST /learning/courses/:id/seen` requiere que haya llegado el evento de finalización con avance suficiente y acredita puntos una sola vez por cuenta y capacitación. El servidor valida las señales del reproductor. YouTube puede impedir reproducir un video de terceros en AgroCIC.

`GET/POST /admin/course-resources` y `PATCH/DELETE /admin/course-resources/:id` gestionan las portadas del catálogo. Los ocho archivos iniciales están en `apps/web/public/images` y tienen copia en Flutter. Las portadas nuevas pueden enlazar imágenes HTTPS. El cambio de portada se propaga por `learning_revision`. Al retirar un recurso, el curso mantiene la imagen de reserva que tenía registrada. `DELETE /admin/courses/:id` archiva el curso. Las antiguas lecciones y puntos ya otorgados se conservan como datos históricos, con las rutas de lecciones retiradas.

## Suelo y fertilización

Aplica en orden `202612050001_soil_management.sql` y `202612050002_managed_soil_methods.sql`, después de las migraciones anteriores. La primera amplía los análisis existentes y conserva los QR y las referencias históricas. La segunda añade evaluación por parcela, publicación técnica y vínculo del cálculo con la revisión del plan. Comprueba `supabase migration list --remote` y `supabase db push --remote --dry-run` en el proyecto correcto. Para una instalación existente utiliza las migraciones incrementales.

| Ruta bajo `/v1` | Operación |
| --- | --- |
| `GET /soil-workspace/summary`, `GET /soil-workspace/localities`, `GET /soil-workspace/samples` | Consultas profesionales limitadas por RLS. El listado acepta `q`, `page`, `size`, `sort`, `ascending`, `location` o la jerarquía geográfica, `type`, `status`, `from` y `to`. Las fechas filtran el muestreo. Los indicadores de parcela usan la última evaluación disponible. Con filtros de muestras, el total de parcelas se limita a las asociadas al conjunto filtrado. |
| `GET /soil-workspace/samples/:id`, `GET /soil-workspace/samples/:id/original` | Identificación, resultados, historial y URL privada temporal. Un libro con varias muestras queda accesible para quien lo importó y administración. |
| `POST /soil-workspace/samples`, `POST /soil-workspace/samples/:id/review` | Alta o corrección con `sample` y `file` opcional como `multipart/form-data`. Las correcciones requieren `id`, `revision` y motivo. La revisión admite `validate`, `enable` y `retire`, con justificación. |
| `GET /soil-workspace/template`, `POST /soil-workspace/excel/preview`, `POST /soil-workspace/excel/import` | Plantilla XLSX, vista previa y confirmación sobre archivo, hoja y huella. El origen conserva la huella, la fila y las celdas. El mismo archivo y fila vuelven a resolver al mismo registro cuando se reintenta con la cuenta que registró la importación. |
| `POST /soil-workspace/geojson`, `POST /soil-workspace/parcels/:id/altitude` | Puntos WGS84 por identificador exacto, con vista previa de los no vinculados, y altitud comprobada de parcela. |
| `GET /soil-workspace/qr-samples`, `POST /soil-workspace/qr-samples/:id/result` | Los QR mantienen su identidad histórica. Administración y agronomía asignada adjuntan el resultado con `file`. |
| `GET/POST /soil-workspace/methods`, `POST /soil-workspace/methods/workbook-draft`, `POST /soil-workspace/methods/:id/state` | Definición o propuesta importada, comprobaciones y transiciones `review`/`publish`. El agrónomo necesita la capacidad `principal_agronomist`. Una propuesta que solo contiene el libro requiere configurar una versión operativa. |
| `GET /soil-workspace/methods/authorizers`, `POST /soil-workspace/methods/authorizers/:id` | Administración consulta y concede o retira la capacidad técnica de agronomía. Cada cambio efectivo se registra en `audit_log` con actor y destinatario. La versión agronómica tiene su propia aprobación. |
| `GET /soil-workspace/methods/coffee-workbook` | Cotejo documental de Lamas desde el original privado con huella verificada. Disponible a administración y agrónomos con permiso técnico. Devuelve fórmulas, valores guardados y reproducidos, y el resultado que afecta cada aclaración. |
| `POST /soil-workspace/methods/coffee-pilot` | Guarda el borrador `CAFE-QUIMICO-LAMAS-PILOTO-1` a partir de la propuesta verificable publicada en el recurso documental. Requiere `principal_agronomist`. La transición a publicación requiere las cinco decisiones técnicas. |
| `GET /soil-workspace/methods/coffee-pilot/parcels/:id` | Compara el último plan de la parcela activa de café y su análisis propio con el alcance de V1. `status` compara con el ejemplo del Excel y `within_scope` aplica la regla de la versión. `scope_reason` y `scope_issues` muestran límites, dependencias y requisitos pendientes. Administración o agrónomo con permiso técnico, con el alcance de su sesión. Es una consulta de solo lectura. |
| `GET/POST /crops/:id/calculations`, `GET /crops/:id/agenda` | Publican el mismo estado de evaluación que ven Aplicar y la web. Cada cálculo guardado conserva versión del método, datos utilizados, revisión de plan y fuente. Una nueva fuente o versión genera una revisión pendiente y el resultado anterior permanece en el historial. |

NestJS ejecuta suma, resta, multiplicación, división, mínimo y máximo de variables declaradas, más condiciones numéricas e intervalos de interpretación. Se configuran unidades, constantes numéricas, etapa, límites y comportamiento de referencia desde formularios. Las variables de parcela disponibles son superficie, densidad, rendimiento objetivo y altitud. Un valor ambiguo, un divisor inválido o una entrada ausente requieren revisión. Nuevas operaciones, conversiones automáticas, agrupaciones espaciales y reglas de recálculo requieren ampliar el motor y sus pruebas. La lectura de Excel inspecciona celdas, caché y fórmulas como datos, con límites de tamaño y sin ejecución de macros.

La selección prioriza un análisis propio utilizable. Para referencias aplica los límites publicados de distancia, altitud, antigüedad y calidad, luego ordena por elegibilidad, distancia y diferencia de altitud. Los resultados para terceros incluyen solo procedencia técnica autorizada. Supabase Realtime publica una marca de actualización por cuenta, con RLS. Web y Flutter vuelven a consultar NestJS al recibir ese evento o al reconectar. `SUPABASE_SERVICE_ROLE_KEY` permanece en `apps/api/.env`; la API la utiliza en la extracción interna, la evaluación de candidatos autorizados y la persistencia de publicaciones y cálculos, después de comprobar la identidad y el alcance.

`issues` en la ficha de análisis y `diagnostics` en la evaluación devuelven `code`, `title`, `message` y `responsible`. Se mantienen `missing` y los estados históricos de cálculo. `own_reviewed_analysis` indica disponibilidad documental; `source` indica la fuente elegida conforme al método. Una labor de fertilización registrada después de un cálculo hace que `requires_recalculation` sea `true` y la solicitud siguiente conserve `pending_configuration` con `result: null`, hasta contar con una regla de recálculo aprobada. El resultado anterior sigue en `runs`.

Para el piloto, `ready_to_calculate` indica que falta ejecutar y guardar la solicitud. `POST /crops/:id/calculations` evalúa el método vigente y persiste el resultado y `input_details`, con el análisis y su revisión, la versión técnica, la revisión del plan y la unidad de cada entrada. `GET` devuelve `saved_plan` cuando el cálculo coincide con las entradas y la fuente vigentes. El objetivo se guarda en `plans.details.target_yield_qq_ha` y la densidad en `plans.details.plants_per_ha`. El valor devuelto por el RPC legado sin clave de servicio sigue pendiente; con el backend configurado, el estado se deriva del método y las entradas reales.

`202612060001_approved_plan_tasks.sql` añade `field_rules.method_version_id` y el evento `plan_calculated`. Su regla necesita una versión vigente compatible con la etapa y modalidad. El cálculo propio guardado, la revisión del análisis y la revisión del plan determinan si la tarea se activa. La agenda utiliza el identificador de cálculo como clave del evento para evitar repetir la labor. Conserva las reglas anteriores de revisión individual y las tareas independientes.

## Observación, agenda y aprendizaje de campo

- `POST /crops/:id/reports` sigue usando el UUID del teléfono y guarda `observed_at`. `created_at` indica cuándo se recibió el reporte. `POST /reports/:id/photos/:photoId` adjunta un archivo multipart `file` a ese mismo reporte. Los reintentos usan el mismo UUID de adjunto. `GET /reports/:id` unifica fotos nuevas y antiguas, y devuelve el nombre de la parcela. Un seguimiento nuevo usa `details.parent_report_id`, `details.location_match` y `details.sector`.
- `POST /admin/assistant/check` permite al administrador comprobar Gemini con un caso fijo de suelo seco sin consultar parcelas ni modificar reportes. Cada prueba consume cuota.
- `GET /reports/:id/guidance` devuelve guías, antecedentes de la misma parcela y seguimientos. `POST /reports/:id/assistant` consulta el proveedor de imágenes bajo demanda. Configura `GEMINI_API_KEY` como secreto del servidor (localmente en `apps/api/.env`). `GEMINI_MODEL` es opcional. Por defecto se usa `gemini-3.5-flash-lite` con `gemini-3.1-flash-lite` de respaldo ante cuota, demora o indisponibilidad. Gemini recibe el contexto agronómico y hasta tres fotos WebP, sin los enlaces privados. En Aplicar solo puede priorizar una de las tareas de observación aprobadas. Sin proveedor disponible devuelve la orientación por historial y nunca altera la observación. `POST /assistant` responde consultas de la agenda y propone una aplicación parcial para revisión humana. No registra ninguna labor.
- `GET /crops/:id/agenda` evalúa las reglas vigentes para el propietario y devuelve las labores, los datos faltantes y las revisiones pendientes. `GET /me/task-reminders` actualiza la agenda antes de cargar los avisos para Android. El agrónomo principal gestiona borradores con `GET/POST /field-rules` y autoriza versiones con `POST /field-rules/:id/approve`. Las revisiones concretas se consultan en `GET /agronomy/field-reviews`. La agenda de labores ordinarias es independiente del motor de dosis, que sigue en `pending_configuration` con `result: null`.
- Con `202612030004_versioned_task_guides.sql`, una agenda evaluada con reglas ordinarias devuelve `routine_evaluated`. Sirve para distinguir un día sin labores de la configuración pendiente. El agrónomo principal puede adjuntar `file` WebP y `alt_text` como `multipart/form-data` a `POST /field-rules/:id/illustration` mientras la versión sea un borrador. `GET /field-rules/:id/guide` entrega motivo, pasos e ilustración opcional de esa versión. El agricultor recibe la guía aprobada. Flutter conserva la respuesta descargada por cuenta y versión para consultarla sin conexión. Para cambiar una ilustración aprobada, se crea una versión nueva.
- El campo `details` de un plan conserva `age_months`, `plants_per_ha`, `transplanted_on`, `last_preflowering_on`, `last_application`, `terrain`, `stage_observations`, `fertilization_mode` y `application_history`. En las labores, `details` admite `unit: "g/planta"`, `plants_treated`, `hectares_treated` y `capture_incomplete` para separar datos desconocidos de valores numéricos.
- `GET /progress` devuelve saldo, nivel y siguiente nivel. El administrador ajusta el importe y la recurrencia de cada acción en `/admin/rewards/rules` y los niveles en `/admin/rewards/levels`. El catálogo autenticado omite el enlace de clases bloqueadas. La base también restringe el detalle y el progreso de esas clases. Se contabiliza un solo evento por tarea vinculada y el desbloqueo conserva el saldo.

Para un entorno que ya tenga las migraciones de YouTube y cupos, instala también `202612010001_coffee_mvp.sql`, luego `202612030001_observation_evidence.sql`, `202612030002_field_agenda.sql` y `202612030003_learning_rewards.sql`. Revisa primero el orden de las versiones pendientes en la simulación de la CLI. La migración de agenda inicializa Premium en cinco parcelas solo si su cupo todavía está vacío y preserva las modalidades ya configuradas.

## API incremental del MVP de café

Aplica `202612010001_coffee_mvp.sql` en un entorno de pruebas antes de iniciar esta versión de la API y los clientes. En una instalación existente usa migraciones incrementales.

| Identidad | Acciones |
| --- | --- |
| Agricultor Premium | `GET/POST /crops/:id/lab-samples` con UUID de cliente reutilizado al reintentar; `GET/POST /crops/:id/sales`; nuevos análisis propios y mensajes. |
| Propietario | `POST /crops/:id/soil-analyses/:analysisId/consent` con `{consent:boolean}` para una transcripción validada. El original sigue sujeto a la URL privada. |
| Administrador y agrónomo asignado | Consultan y procesan los QR desde `/soil-workspace/qr-samples`. El laboratorio se registra como institución emisora. Los identificadores y asignaciones históricas se conservan. |
| Agrónomo asignado | `POST /crops/:id/activity-corrections` con actividad o revisión de plan, propuesta, justificación y respaldo técnico. Ambos clientes consultan `GET` en esa ruta. |
| Agrónomo principal | `GET/POST /agronomic-rules/versions`, `POST /agronomic-rules/versions/:id/approve` y borradores de cuestionario. |
| Directiva | `GET /commercial/review` y `POST /commercial/review/:id` con respaldo técnico. `GET /commercial/catalog` expone la composición y los datos comerciales autorizados según vigencia. |

Las capacidades `laboratory`, `principal_agronomist` y `commercial_approval` se conceden a identidades de prueba por el operador de la base en `public.mvp_staff_permissions`. Las sesiones autenticadas solo pueden consultar las capacidades que les corresponden. Las comprobaciones en base de datos también rigen cuando se usa PostgREST directamente. El vínculo de plan de una labor usa la revisión de `plan_versions`; la solicitud de cálculo público sigue devolviendo `pending_configuration` con `result: null`. Véanse [decisiones y trazabilidad](MVP_CAFE_20261201.md).

## Arranque

Desde la raíz del repositorio:

```bash
npm install
cp apps/api/.env.example apps/api/.env
npm run dev:api
```

Configura `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` y `CORS_ORIGINS` en `apps/api/.env`. `SUPABASE_ANON_KEY` se acepta como alias para proyectos con claves heredadas. La API escucha en `http://localhost:4000/v1`. La documentación de rutas está en `http://localhost:4000/docs` durante desarrollo. Para producción, `npm run build --workspace apps/api` y `npm run start --workspace apps/api`.

`GET /v1/health` sólo comprueba el proceso y muestra si hay configuración. `GET /v1/health/ready` además comprueba el acceso al catálogo de la base de datos; devuelve 503 cuando faltan migraciones o conexión. Una configuración incompleta nunca devuelve datos ficticios.

## Configurar la base de datos

Las migraciones de `supabase/migrations/` crean el esquema, políticas RLS, bucket privado, transacciones y catálogos. La segunda migración instala los tipos de cultivo y tres cursos con nueve lecciones. `seed.sql` repite únicamente esos datos con `ON CONFLICT DO NOTHING`, por lo que es seguro para reinicialización local.

Con la CLI de Supabase instalada:

```bash
supabase login
supabase link --project-ref TU_PROJECT_REF
supabase db push
```

Para desarrollo completamente local se necesita Docker y la CLI:

```bash
supabase start
supabase db reset
```

Como alternativa, ejecuta los dos archivos de migración **en orden** en el SQL Editor de un proyecto nuevo de Supabase. No ejecutes la primera migración más de una vez manualmente. Esta entrega no migra datos de Firestore.

Configura los redirects de Supabase Auth para la web y móvil, las URLs de producción reales, la confirmación de correo y un proveedor SMTP propio antes de abrir el registro al público. No pongas la service-role key en Next público ni en Flutter.

## Primer administrador

Registra primero tu cuenta mediante el flujo normal. En el SQL Editor de Supabase, como propietario del proyecto, ejecuta sustituyendo el correo:

```sql
update public.profiles
set role = 'admin'
where id = (select id from auth.users where email = 'tu-correo@ejemplo.com');
```

El metadato `role` enviado durante el registro **no concede permisos**. Los siguientes cambios de rol se realizan desde el panel con `PATCH /v1/admin/users/:id/role`. No se puede quitar ni eliminar al último administrador. Al retirar el rol de agrónomo se eliminan sus asignaciones.

## Modelo de acceso

Todos los endpoints salvo health y catálogo requieren `Authorization: Bearer <access_token>` de Supabase Auth. El guard consulta `auth.getUser(token)`, obtiene el rol persistido y crea un cliente Supabase con el mismo token del usuario. Las peticiones ordinarias no usan service-role.

- **Agricultor:** administra sus cultivos y registros; sólo ve su información y archivos.
- **Agrónomo:** lee los cultivos que le asignó un administrador; responde reportes solicitados y revisa planes. No modifica las observaciones del agricultor.
- **Administrador:** administra catálogos, usuarios, reglas, contenido y asignaciones. Tiene acceso de lectura a los cultivos para acompañamiento y revisión.

RLS también se aplica si alguien omite la API y llama directamente a Supabase. Las columnas `owner_id`, `role`, estados de revisión y aprobaciones tienen permisos separados. Las funciones privilegiadas comprueban el usuario y la asignación dentro de la transacción.

## Entidades y convenciones

Los nombres JSON son `snake_case`. IDs UUID, fechas ISO 8601, coordenadas decimales, superficie en hectáreas. Cada fila de `crops` representa una unidad de manejo: una especie cultivada en una parcela nombrada. Dos parcelas con café son dos filas independientes; el catálogo `crop_types` representa la especie. Se pueden añadir más especies desde administración.

Las colecciones devuelven arrays; los detalles y creaciones devuelven objetos. Los errores tienen formato Nest `{statusCode,message,error}`. `400` significa datos/transición inválidos, `401` sesión inválida, `403` permiso denegado, `404` registro inaccesible/inexistente, `409` conflicto y `503` servicio no configurado o inaccesible.

Las listas operativas cargan hasta 500 registros recientes por petición; usuarios/asignaciones hasta 1.000 y notificaciones hasta 100. Los permisos no dependen de esos límites. Antes de ampliar a cuentas con historiales mayores se debe extender la navegación con paginación explícita. El CSV recorre los registros del cultivo por lotes y exporta el historial completo, sin el límite de la pantalla.

El contrato de rutas completo está en [CONTRACT.md](./CONTRACT.md). Además de ese contrato existen `POST /admin/lessons`, `PATCH /admin/lessons/:id` y `GET /admin/audit`.

## Flujos de escritura

### Reporte

`POST /crops/:id/reports` guarda kind `plot`, `crop`, `incident` o `visit`. Su estado inicial siempre es `saved`. El UUID opcional del cliente vuelve seguro un reintento: el mismo UUID con el mismo contenido devuelve el registro existente; si representa otro contenido responde conflicto. El reporte se puede editar mientras está guardado. Una vez enviado a revisión se conserva como evidencia y las observaciones nuevas se guardan por separado.

`POST /reports/:id/request-review` cambia el estado y crea notificaciones internas para los agrónomos asignados. No inventa profesional, diagnóstico ni plazo. `POST /agronomy/reports/:id/reviews` guarda una respuesta, cambia el estado, notifica al propietario y deja rastro de auditoría en una transacción.

### Labor y tarea

`PATCH /tasks/:id` permite editar título, categoría, fecha y notas. Para marcar ejecución parcial, completada u omitida usa **`POST /crops/:id/activities`** con `task_id`. La función SQL `record_activity` guarda la labor y actualiza la tarea en la misma transacción. No se marca completado por abrir una guía. Las labores son un historial inmutable y un reintento no revierte una tarea ya cerrada.

Ejemplo:

```json
{
  "id": "11111111-1111-4111-a111-111111111111",
  "task_id": "22222222-2222-4222-a222-222222222222",
  "title": "Inspección del cultivo",
  "category": "observation",
  "performed_at": "2026-11-10T13:00:00Z",
  "status": "partial",
  "notes": "Queda pendiente el sector norte",
  "details": {}
}
```

Los UUID deben generarse una vez en el dispositivo y conservarse junto con el payload hasta sincronizar. La cola debe pertenecer a una sola sesión de usuario. Las fechas de labores futuras se rechazan.

### Fertilización

El agricultor crea un `draft`, adjunta análisis y contexto y solicita revisión. Sólo el agrónomo asignado o administrador puede devolver `approved` o `changes_requested`. El motor no propone fertilizantes, dosis o fechas calculadas sin una regla agronómica validada. Los datos de observación, la información incompleta y la actividad en la app son conceptos diferentes.

### Aprendizaje

Tres cursos iniciales con contenido textual completo. `POST /learning/lessons/:id/complete` guarda un hito por usuario y lección; repetirlo no multiplica puntos. Los desafíos `first_crop`, `first_report`, `first_activity`, `first_lesson` dan 10, 30, 20 y 10 puntos respectivamente, derivados de registros existentes. Las funciones agronómicas permanecen accesibles sin recompensas.

La migración `202612010002_learning_youtube.sql` añade el campo opcional `youtube_url` a cursos y lecciones. En las rutas de administración, un enlace de video, Short o transmisión se guarda como URL HTTPS estándar. En `PATCH`, enviar `null` o un texto vacío quita el video y omitir el campo conserva su valor.

Web y Flutter escuchan cambios en `learning_revision` por Supabase Realtime y consultan de nuevo su ruta. La señal contiene solo una revisión. Los cursos publicados se consultan en `/learning/courses` y los borradores en `/admin/courses` con permisos de administrador. Para habilitar la actualización en vivo, verifica que `learning_revision` pertenezca a la publicación `supabase_realtime`.

## Archivos WebP

`POST /uploads` usa `multipart/form-data`, campo `file` y `crop_id` opcional. El servidor acepta JPG, PNG, WebP y PDF; algunas instalaciones de sharp también permiten HEIC/HEIF, y si el decodificador no está disponible se pide JPG/PNG/WebP. Límite de entrada de 10 MiB; imágenes de hasta 40 millones de píxeles se orientan, limitan a 1.920 px y convierten a WebP con calidad 84. El procesamiento elimina metadatos de origen.

Los PDF se conservan como PDF porque son documentos. El bucket `agrocic-media` es privado. Las imágenes se almacenan en rutas `userUUID/fileUUID.webp`, sin sobrescritura. La tabla `media_files` vincula propietario, cultivo, MIME y tamaño. `GET /uploads/url?path=...` devuelve `{path,signed_url}` con caducidad de diez minutos, respetando permisos del usuario y del agrónomo asignado. Guarda `path` en tus registros, no la URL temporal.

`PATCH /me` acepta `avatar_path`; `PATCH /crops/:id` acepta `photo_path`; el trigger de la base impide vincular el archivo de otra persona. Un agrónomo puede ver archivos asociados a sus cultivos asignados o a sus reportes/planes, pero no archivos personales ajenos.

## Reglas, clima y notificaciones

La orientación inicial usa reglas descriptivas, devuelve siempre `status: unconfirmed` y no se anuncia como diagnóstico. Incluye el contexto de reglas activas del catálogo. No requiere un proveedor de IA ni una clave de Gemini. Un futuro proveedor puede añadir análisis con procedencia y validación sin sustituir las aprobaciones humanas.

El clima consulta Open-Meteo con coordenadas guardadas y un timeout de ocho segundos; mantiene caché de diez minutos. Devuelve fuente, fecha de consulta, unidades y zona horaria. Si falta ubicación o falla el proveedor, informa del problema y mantiene disponibles los registros. Consulta los términos del proveedor antes de usar su servicio comercial.

Las notificaciones de revisión se guardan en la base y aparecen dentro de la app/panel. Esta implementación no configura FCM, APNs ni un proveedor externo de push. La preferencia de revisiones controla las nuevas notificaciones internas. Las preferencias de labores y aprendizaje se conservan para esos canales; programar avisos por fecha o envíos push requiere agregar el planificador y el proveedor correspondientes.

## Eliminación de cuenta

`DELETE /me` exige el cuerpo `{"confirmation":"ELIMINAR"}` y una confirmación previa en la interfaz. `SUPABASE_SERVICE_ROLE_KEY` sólo se utiliza en este flujo para eliminar los objetos propios y la cuenta de Auth. Si no está configurada responde 503 con explicación; nunca simula éxito. La eliminación de Auth borra en cascada datos de la cuenta y conserva respuestas profesionales de terceros con autor anónimo cuando corresponda. Debe quedar otro administrador antes de eliminar una cuenta administradora.

## Verificación

```bash
npm run typecheck --workspace apps/api
npm run build --workspace apps/api
npm test --workspace apps/api
```

Las pruebas ejecutan las migraciones reales en PostgreSQL embebido (PGlite), proporcionando sólo los esquemas `auth` y `storage` que Supabase normalmente crea. Verifican aislamiento entre agricultores, roles, asignación profesional, referencias a archivos, transacciones e idempotencia. Las pruebas HTTP usan un autenticador simulado para comprobar guardas, validación y restricciones de entrada. No sustituyen una comprobación final contra tu proyecto Supabase, su servicio Auth, correos y Storage.

Referencias técnicas: [RLS de Supabase](https://supabase.com/docs/guides/database/postgres/row-level-security), [Storage access control](https://supabase.com/docs/guides/storage/security/access-control), [NestJS authentication](https://docs.nestjs.com/security/authentication), [NestJS validation](https://docs.nestjs.com/techniques/validation).

## Flujo de café

Todas las rutas usan el token Supabase Auth. Los endpoints que aceptan un identificador de parcela verifican el acceso mediante RLS o una operación transaccional con validación explícita de propiedad.

| Operación | Contrato |
|---|---|
| `GET /me/modality` | Configuración de la modalidad vigente con `parcel_limit`, `message_limit`, `benefits`, `billing_status` y `message_status` |
| `GET /crops/:id/calculations` | Estado del motor y últimas solicitudes |
| `POST /crops/:id/calculations` | `analysis_id` y `parent_id` opcionales, ambos de la parcela. Guarda las entradas y responde `pending_configuration` con `result: null` |
| `GET /crops/:id/plan-versions` | Historial de versiones de planes existentes |
| `GET /crops/:id/soil-analyses` | Originales asociados, fuente, fecha, estado, texto y parámetros candidatos conservados con su grafía original |
| `POST /crops/:id/soil-analyses` | Multipart con `file`, y opcionalmente `source` y `sampled_on` (AAAA-MM-DD). PDF, JPEG, PNG o WebP hasta 10 MB |
| `GET /crops/:id/soil-analyses/:analysisId/url` | URL privada firmada por 600 segundos |
| `GET /crops/:id/case/messages` | Últimos 50 mensajes con autor, rol al enviar, fecha y recibos. `before` filtra por fecha |
| `POST /crops/:id/case/messages` | `body` de hasta 10 000 caracteres |
| `POST /crops/:id/case/read` | `ids` de mensajes, hasta 100. Repetir un recibo es seguro |
| `GET, POST /crops/:id/case/proposals` | `kind` (`observation` o `correction`), `justification`, `analysis_id` opcional y `proposed_values`. Estado pendiente |
| `GET, POST /crops/:id/production` | `harvested_on` (AAAA-MM-DD), `quantity`, `unit` y `notes` opcional |
| `GET, POST /crops/:id/expenses` | `incurred_on`, `description`, `amount` y `currency` para gastos independientes |
| `GET, POST /crops/:id/laboratory-followups` | Borrador de seguimiento con `analysis_id` opcional dentro de la misma parcela |
| `GET /crops/:id/record-totals` | `expenses` por moneda y `production` por unidad, con `total` y `records` |
| `GET /library?q=...` | Guías publicadas y revisadas con fuente, síntomas y URL de ilustración WebP opcional |

Para `POST /crops/:id/activities`, una aplicación completa o parcial de fertilización incluye `details.product`, `details.quantity` (> 0) y `details.unit` (`kg`, `g`, `L` o `mL`). Cuando se registra un gasto, `details.expense` es un importe no negativo y `details.currency` contiene el código de moneda. Los formularios iniciales registran gastos en PEN. Utiliza el mismo UUID en el reintento y conserva el contenido del cuerpo. Cuando el registro se vincula a una tarea, ambas escrituras se confirman juntas.

La extracción distingue `pending`, `extracted`, `unreadable` y `unavailable`. El texto de OCR es material de revisión. Para transcribir o corregir un parámetro utiliza la ruta de propuestas y conserva su valor y unidad originales. La revisión técnica de la parcela permanece pendiente.

### Administración

- `GET /admin/coffee/soil-analyses` consulta el estado de documentos por parcela.
- `GET /admin/soil-references?bounds=sur,oeste,norte,este` filtra la base territorial. `POST /admin/soil-references/import` recibe `{records: [{source, sampled_on?, latitude, longitude, parameters: [{name, value, unit?}]}]}`. `POST /admin/soil-references/:id/review` registra la revisión de un dato importado.
- `GET /admin/agronomic-configuration` lista versiones en borrador. `POST /admin/agronomic-configuration/formulas` recibe `version`, `input_schema` y `parameters`. `POST /admin/agronomic-configuration/questionnaires` recibe `version` y `definition`. Guardar una versión no activa cálculos.
- `GET /admin/modalities` y `PATCH /admin/modalities/:code` administran beneficios y límites. `PARCEL_LIMIT_REACHED`, `PARCEL_LIMIT_PENDING` y `MESSAGE_LIMIT_PENDING` son errores HTTP 409.
  - `parcel_limit` admite enteros positivos. La migración `202612010003_editable_parcel_limits.sql` publica el código y el cupo de cada plan en `plan_limits` y preserva los valores configurados. Al reducir el cupo se conservan las parcelas existentes y se bloquean las nuevas altas o reactivaciones mientras la cuenta esté en el límite o por encima.
- `GET, POST /admin/library` y `PATCH /admin/library/:id` administran guías. Publicar declara que el contenido ha sido revisado. `POST /admin/library/:id/image` admite una ilustración, la convierte a WebP y la conserva de forma privada. La API entrega URLs temporales al consultar guías publicadas. El campo `image` sigue admitiendo un recurso incluido con los clientes.
- `GET /admin/commercial` y `POST /admin/commercial/{suppliers,products,agreements}` permiten trabajar con los catálogos de borrador.
- `/agronomy/plans/:id/review` con `changes_requested` registra una propuesta. `approved` responde con conflicto mientras la aprobación esté pendiente.
