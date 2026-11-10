# API y Supabase de AgroCIC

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
