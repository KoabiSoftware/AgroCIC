# Pantallas y recorridos implementados

Las 36 vistas de diseño se tradujeron a pantallas, pasos y estados reutilizables. No son 36 pasos obligatorios ni 36 formularios duplicados. El agricultor usa cuatro destinos principales: **Inicio, Aplicar, Progreso y Perfil**.

| Grupo visual | Implementación Flutter | Qué conecta |
|---|---|---|
| Bienvenida, registro, ingreso y recuperación | `screens/auth.dart` | Supabase Auth, verificación por correo, recuperación y enlace de retorno. |
| Elegir especie, datos y ubicación | `screens/crops.dart` | Catálogo API, asistente, GPS/mapa, creación y resumen. |
| Mis cultivos y ficha | `screens/crops.dart` | Selector, actualización, fotografía propia y archivo. |
| Inicio expandido/compacto, funciones y contexto | `screens/home.dart` | Resumen del cultivo activo, ficha incompleta, accesos a observaciones y clima. |
| Estado de parcela/cultivo, incidente, visita sin novedades | `screens/reports.dart` | Formularios adaptados a la observación y UUID previo al envío. |
| Cámara, foto y revisión del contenido | `screens/reports.dart` + selector nativo | Captura o galería, descripción, fecha, vista previa y confirmación. |
| Resultado, orientación y seguimiento profesional | `screens/reports.dart` | Estado guardado/pendiente, guías, solicitud y respuestas del agrónomo. |
| Agenda, tarea y plan | `screens/work.dart` | Tareas, borrador, PDF de suelo, solicitud de revisión y notas técnicas. |
| Guía, registro y confirmación | `screens/work.dart` | Lista preparatoria, registro explícito parcial/completo/no realizado y transacción. |
| Historial y exportación | `screens/work.dart` | Diario por cultivo y CSV compartible. |
| Progreso, desafíos y reconocimiento | `screens/progress.dart` | Hitos reales, puntos y reconocimientos; sin bloquear manejo agronómico. |
| Perfil, edición, preferencias y sincronización | `screens/profile.dart` | Datos propios, avisos internos, cola, salida y eliminación confirmada. |
| Cursos y lecciones | `screens/learning.dart` | Contenido publicado, lecciones y avance de aprendizaje. |

## Agricultor nuevo

Crear cuenta → confirmar correo si está activado → seleccionar especie → nombrar parcela y completar los datos conocidos → ubicar o continuar sin GPS → crear cultivo → Inicio. Los datos desconocidos se conservan como pendientes, sin convertirlos en un riesgo crítico.

## Observación con fotografía

Seleccionar cultivo → Reportar problema → describir lo observado → tomar/elegir foto → revisar fecha y destino → guardar. Con conexión se recibe el identificador del reporte; si falla la red, se muestra el estado pendiente y se conserva para sincronizar. Tras enviarse, se puede consultar orientación descriptiva y solicitar revisión agronómica.

## Labor planificada

Aplicar → crear/abrir tarea → consultar contexto/plan revisado → registrar lo que realmente se hizo → elegir parcial/completada/no realizada → guardar. Abrir una guía o marcar pasos preparatorios no registra automáticamente una aplicación.

## Trabajo profesional

Un administrador registra la cuenta del profesional mediante el flujo normal de cuenta, le asigna rol agrónomo y vincula cultivos. El profesional ingresa en `/panel`, revisa los reportes/planes de sus asignaciones y guarda su respuesta. El agricultor puede consultar la revisión y recibe una notificación interna.

## Más especies

El administrador incorpora especies al catálogo. El agricultor puede crear parcelas de ellas mediante el mismo flujo. Fotografías, tareas, reportes y planes se organizan sin suponer que todos los cultivos son café. Los protocolos específicos se incorporan como contenido/guías revisados; el nombre de una especie por sí solo no genera dosis ni tratamientos.

## Sin conexión

Consulta el resumen previamente cargado y registra observaciones o labores. Los nuevos cultivos, consultas de clima, mapas remotos y revisiones profesionales requieren red. La pantalla de sincronización muestra pendientes y errores; se puede reintentar o descartar una entrada. No cierres sesión si deseas conservar los pendientes locales.
