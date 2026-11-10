# Arquitectura y operación

## Recorrido de una petición

El navegador y Flutter autentican directamente con Supabase Auth. El SDK mantiene y renueva la sesión. Los datos de negocio se solicitan a NestJS usando `Authorization: Bearer <access_token>`. La API valida la sesión con Supabase, aplica los DTO y conserva el JWT al consultar PostgreSQL/Storage. Las reglas RLS son la última frontera de autorización y no dependen de que el usuario utilice la interfaz oficial.

La `service_role` no participa en consultas habituales. Sólo la eliminación explícita de una cuenta usa el cliente administrativo, después de verificar al usuario y la confirmación. Esta clave permanece en la API.

## Entidades

| Entidad | Responsabilidad |
|---|---|
| profiles | Identidad de aplicación, rol y preferencias; enlazada a Auth. |
| crop_types | Catálogo de especies. Desactivar una especie no borra ni oculta el historial existente. |
| crops | Especie cultivada en una parcela con nombre, propietario, etapa, superficie y ubicación. |
| assignments | Agrónomos autorizados a consultar y revisar un cultivo. |
| reports | Observaciones del agricultor, síntomas declarados, contexto y fotografías. |
| reviews | Respuesta profesional, autor y fecha. |
| tasks | Trabajo planificado y estado derivado de registros de ejecución. |
| activities | Diario de labores realizadas, parciales o no realizadas; UUID idempotente. |
| plans | Borrador, solicitud y resultado de revisión; notas del agricultor y agrónomo separadas. |
| media_files | Metadatos y pertenencia de archivos privados. |
| courses / lessons / lesson_progress | Contenido de aprendizaje y avance por usuario. |
| agronomic_rules | Guías con versión y ámbito de especie, administradas desde el panel. |
| notifications | Bandeja interna de revisiones y avisos. |
| audit_log | Cambios profesionales y administrativos relevantes. |

## Roles

El agricultor administra sus unidades de cultivo. Puede documentar problemas sin conocer su diagnóstico. El agrónomo accede a cultivos asignados y emite revisiones. El administrador gestiona roles, asignaciones, especies, contenidos y guías; no hay un parámetro de cliente que convierta a un usuario en administrador.

Las asignaciones comprueban el rol de destino. Al retirar el rol agrónomo se retiran sus asignaciones. El último administrador está protegido frente a su retirada y eliminación. Las funciones SQL con privilegios elevados utilizan `search_path` explícito y verifican al actor.

## Estados de negocio

- Un reporte se guarda como `saved`; la solicitud explícita lo lleva a `review_requested`; una respuesta autorizada lo lleva a `reviewed`. La evidencia enviada no se sobrescribe durante una revisión.
- Un plan empieza en `draft`, pasa a `review_requested` y recibe `approved` o `changes_requested`. Las notas originales y las notas de revisión se conservan en campos distintos.
- Una tarea empieza en `pending`. `record_activity` registra un evento `partial`, `completed` o `skipped` y actualiza su tarea en la misma transacción. Una tarea cerrada no admite una nueva ejecución accidental.
- La sincronización local no es un estado agronómico. `queued`/pendiente se conserva en el dispositivo y sólo se presenta como enviado después de la respuesta de la API.

## Fotografías y documentos

Se acepta multipart en `/v1/uploads`, con límite de 10 MB. Las fotografías se decodifican, orientan, redimensionan dentro de 1920×1920 y convierten a WebP. Se retiran metadatos al recodificar. El análisis de suelo puede adjuntarse como PDF. Los archivos viven en un bucket privado con rutas por usuario y UUID; una vista necesita autorización y URL firmada.

Una fotografía ilustrativa empaquetada no se asigna como evidencia real. Sólo una foto que suba el usuario puede convertirse en evidencia o foto propia de una parcela.

## Desconexión y concurrencia

Flutter conserva una copia por cuenta del resumen necesario para consultar cultivos previamente cargados, y una cola persistente de observaciones/labores. Las fotografías pendientes se guardan junto al evento. No se guardan contraseñas manualmente. Se comprueba la identidad al cambiar de sesión y al procesar respuestas; cerrar sesión elimina los datos locales de esa cuenta, tras advertir si quedan pendientes.

Un UUID se crea antes del primer intento de guardar. Las funciones SQL serializan reintentos del mismo UUID, devuelven el evento existente cuando coincide y rechazan reutilizar el identificador con contenido distinto. Registrar la labor y actualizar la tarea es atómico.

No se sustituyen los errores de validación o permisos por un éxito local. Los errores de transporte admiten reintento. Si una escritura termina correctamente y falla la posterior recarga de la pantalla, la escritura sigue siendo exitosa; no se invita al usuario a duplicarla.

## Operación

El proceso API utiliza CORS con orígenes explícitos, cabeceras de seguridad, límites de peticiones y validación de campos. Las consultas meteorológicas tienen tiempo límite y caché; una caída del proveedor no impide consultar los registros agrícolas. El CSV protege contra interpretación de fórmulas y recorre todas las páginas del historial.

Los archivos de entorno reales, claves, cachés, dependencias y compilaciones no forman parte del paquete fuente. La preparación de configuración valida que ninguna clave secreta se envíe a clientes. Para publicar, usa HTTPS, SMTP propio, copias de seguridad de Supabase, dominio real y firma móvil propia.

## Referencias técnicas

- Supabase RLS: https://supabase.com/docs/guides/database/postgres/row-level-security
- Supabase Auth y clientes Next.js: https://supabase.com/docs/guides/auth/server-side/creating-a-client
- Supabase enlaces de retorno móviles: https://supabase.com/docs/guides/auth/native-mobile-deep-linking
- Autenticación NestJS: https://docs.nestjs.com/security/authentication
- Flutter SDK estable: https://docs.flutter.dev/install/archive

Las implementaciones y pruebas del repositorio son la referencia del comportamiento concreto de AgroCIC.
