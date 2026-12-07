# Pantallas y recorridos implementados

## Dashboard, cuenta y biblioteca web

1. Abre **Dashboard**, arriba de **Mi campo**, como administrador o agrónomo. En **Gestionar** verás las métricas de la plataforma o de tus asignaciones, según el rol. En **Mi campo** verás tus propias parcelas, reportes, labores y tareas pendientes. Pasa el puntero por un mes del gráfico o selecciónalo con Tab para consultar sus cantidades. Los grupos bajo **Gestionar** se abren y cierran desde su propio encabezado.
2. Usa el botón del logo para plegar la barra lateral. La barra plegada muestra los módulos principales permitidos. Pulsa **Mi campo** o **Gestionar** para desplegar la barra con sus opciones. En el encabezado, abre tu cuenta y elige **Ver perfil** para editar tus datos, foto y preferencias. Junto al título puedes abrir **Acceso profesional** o iniciar la eliminación, que requiere confirmación explícita.
3. En **Gestionar → Recursos → Agregar imagen**, elige **URL de la imagen** o **Desde mi dispositivo**. Puedes previsualizar un JPEG, PNG o WebP antes de guardar. La galería permite editar o retirar el recurso. Al editar una capacitación, abre **Fotografía de portada** y selecciona una miniatura para ver su vista ampliada.
4. En **Suelo y fertilización**, busca por código o institución y abre **Más filtros** para consultar el catálogo geográfico y seleccionar fechas, tipo o revisión. En el mapa, pulsa **Muestras** o **Parcelas** para mostrar u ocultar cada capa. Los puntos naranjas resaltan las coordenadas confirmadas de las muestras. Si varias muestras coinciden en un punto, pulsa su número para consultar cada análisis.
5. En **Mi cuenta → Modalidad de cuenta**, puedes volver al plan Gratuito si tus parcelas activas caben en su cupo. Si tienes más parcelas, elige cuáles archivar antes de confirmar. La portada ofrece el acceso al registro gratuito y a la página de Premium. **Cambiar a Premium** abre el aviso de la futura pasarela de pago.
6. En **Gestionar → Administración → Usuarios y roles**, el administrador puede pulsar el icono de tarjeta de cualquier cuenta para asignar Gratuito o Premium. Premium requiere fechas de inicio y fin, ambas incluidas según la hora de Perú. El titular recibe un aviso privado en AgroCIC y puede marcarlo como leído. Al vencer, se aplica el cupo de Gratuito para nuevas altas y reactivaciones. Las parcelas existentes y sus historiales se conservan.

## Ubicar un cultivo

En **Mi campo → Mis cultivos** abre **Ubicar parcela**, o busca **Ubicación de la parcela** en el formulario de alta o edición. **Usar mi ubicación** pide el permiso del dispositivo y muestra el punto detectado con su precisión estimada. Puedes ajustar el punto en el mapa y editar la localidad, el caserío o la referencia que se guardará. En Flutter se usa el mismo catálogo para sugerir la localidad del punto seleccionado. En el navegador, la ubicación del dispositivo requiere HTTPS o `localhost`.

## Web y mantenimiento

1. Como administrador, abre **Gestionar → Contenidos y web → Web y mantenimiento**. En **Imágenes de la portada**, pulsa el lápiz de la imagen, elige **Dispositivo** o **Recursos**, revisa la vista previa y guarda. El icono de restaurar recupera la imagen original. La portada actualiza su contenido mediante Realtime.
2. En **Descarga de Android**, sube el APK firmado. Selecciona su versión, indica la URL pública HTTPS de la portada, activa **Mostrar «Descargar APK Android»** y guarda la publicación. Subir el archivo prepara la versión. Guardar la publicación la ofrece a los usuarios. Puedes ocultar la descarga conservando el archivo e historial.
3. Activa **Pausar el acceso a la plataforma** y guarda el mensaje de mantenimiento. Las sesiones web y las compilaciones Android conectadas muestran el aviso. Para reactivar, vuelve al mismo módulo y guarda la casilla desmarcada.
4. Una compilación Android anterior a la versión anunciada muestra **Hay una actualización pendiente**. **Ver actualización** abre la portada con el botón destacado. Para instalar sobre la app existente, Android comprueba el paquete, el certificado y el código de versión. El piloto fuera de la laptop requiere una API pública HTTPS en la compilación publicada.

## Suelo y fertilización

### Piloto químico de café

1. El administrador identifica la cuenta del agrónomo que firmará la metodología y le concede el permiso en **Suelo y fertilización → Métodos y reglas → Permisos de publicación técnica**. El agrónomo abre **Piloto químico de café · CAFE-QUIMICO-LAMAS-PILOTO-1**, guarda el borrador, compara sus resultados con el libro y lo envía a revisión. Para publicar debe registrar las cinco decisiones de cálculo inicial y la justificación. Si el criterio exige cambiar una fórmula o ampliar el alcance, se prepara otra versión con sus propias pruebas.
2. En **Piloto químico de café → Comprobar compatibilidad de una parcela**, selecciona la parcela que el agricultor confirme. La vista usa la modalidad, el rendimiento objetivo y la densidad registrados, y muestra el análisis propio y su estado de revisión. Cada entrada indica si coincide con Lamas, difiere o aún falta. Administración confirma cuenta, parcela e informe con el propietario y registra el vínculo en **Análisis de suelo**. El solicitante impreso queda en la procedencia del documento. La consulta de compatibilidad es de solo lectura. El piloto usa un análisis propio validado con las variables del caso; las coordenadas se completan para el mapa y la selección territorial se gestiona por un recorrido independiente.
3. El agricultor abre el formulario de plan de su parcela en producción, registra modalidad química, objetivo y densidad reales, y guarda. En Flutter abre **Aplicar → Plan de abonamiento**. En web abre **Inicio → Servicios de la parcela → Abonamiento**. Cuando la pantalla indique que los requisitos están completos, pulsa **Generar plan de fertilización**. En la pantalla y en el historial puede consultar el cálculo guardado con sus unidades y procedencia.
4. Para programar una labor, el agrónomo usa **Reglas de labores por etapa**, selecciona **Plan inicial calculado**, elige la versión publicada, la etapa, la modalidad, la fecha relativa y los pasos, y aprueba la guía. Una regla de este tipo solo se genera con el cálculo propio vigente guardado. El piloto inicial puede emitirse mientras faltan guías. Las reglas para aplicaciones posteriores se validan por separado.

### Gestión general

1. Entra a **Panel → Suelo y fertilización** con una cuenta de administración o agronomía. En **Resumen** puedes filtrar por departamento, provincia, distrito, localidad, periodo, tipo y estado. El mapa muestra puntos confirmados de muestras y parcelas autorizadas. Abre un punto para consultar su muestra. En el mismo resumen se puede registrar la altitud comprobada de las parcelas autorizadas.
2. En **Análisis de suelo → Registrar análisis**, indica el código y la institución, elige la parcela si se comprobó la relación y completa las fechas y los campos disponibles. Selecciona una localidad existente o escribe su jerarquía para registrarla en el catálogo. Si falta el punto exacto, deja latitud y longitud vacías. Para UTM conserva las coordenadas originales y confirma zona, hemisferio y datum antes de registrar una conversión WGS84. Puedes guardar un borrador sin documento o adjuntar PDF, JPEG, PNG o WebP.
3. En **Importar archivos y ubicaciones**, descarga la plantilla o abre el XLSX, elige la hoja, relaciona sus columnas, revisa las filas y corrige los errores antes de confirmar. El formulario de café de Lamas se reconoce por su estructura, incluidas las celdas combinadas. Antes de confirmar esa fila, completa el departamento que falta en el formulario. El resumen de importación distingue registros nuevos y reutilizados. El GeoJSON acepta `FeatureCollection` con puntos WGS84 y un `id` exacto de la muestra. Resuelve los vínculos ambiguos desde el listado.
4. Abre la muestra y coteja **Documento de respaldo**, **Campos extraídos**, **Datos registrados o importados** y **Resultados revisados**. Registra cada valor con su unidad, tabla y tipo. Una corrección mantiene la identidad y deja la versión anterior en **Historial de cambios**. Los candidatos a referencia requieren revisión, fecha, coordenadas y altitud para habilitarse. Una muestra propia requiere consentimiento del agricultor. **Retirar del uso futuro** conserva su historial. Los QR existentes se consultan en **Muestras con QR** y el resultado lo registra el administrador o el agrónomo asignado.
5. En **Métodos y reglas**, el administrador gestiona el acceso desde **Permisos de publicación técnica**. El agrónomo con permiso selecciona cultivo, modalidad y versión. Puede inspeccionar un libro y guardar una propuesta, o definir variables, coeficientes, operaciones, condiciones, interpretaciones, criterios de referencia y resultados esperados. Guarda el borrador, compara las salidas, pásalo a revisión y autoriza su publicación con justificación. Si ya hay una versión vigente para el cultivo y la modalidad, utiliza **Crear versión a partir de esta** para comparar con ella.
6. El agricultor encuentra los resultados revisados y documentos propios en **Análisis de suelo** y la procedencia del cálculo en **Aplicar → Plan de abonamiento**. Si cambian el método o el análisis, puede guardar una revisión y consultar el resultado anterior en su historial. La app permite descargar análisis y planes para consulta. Las URLs de los originales se solicitan en línea con la cuenta autorizada.

Para conceder el permiso, entra como administrador en **Panel → Suelo y fertilización → Métodos y reglas → Permisos de publicación técnica**, identifica la cuenta existente del agrónomo designado y pulsa **Conceder permiso técnico**. Ese permiso permite gestionar y publicar métodos conservando el rol de agrónomo. En **Metodología de café · Caso Lamas**, **Comparar valores del Excel y la reproducción** muestra el cotejo privado; revisa **Operaciones pendientes de aclaración** antes de crear una versión operativa.

La ficha distingue solicitante del informe, cuenta propietaria, revisión documental y ubicación. Se puede abrir y transcribir una muestra aunque falte el punto. Una referencia requiere ubicación y altitud confirmadas de la parcela y de la muestra. Con análisis propio se comprueban las variables del método vigente; si exige altitud hay que registrarla. Una aplicación nueva posterior a un cálculo abre el estado de recálculo pendiente y conserva el resultado histórico.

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
| Agenda, tarea y plan | `screens/work.dart` y `screens/parcel_services.dart` | Tareas, historial, solicitudes de cálculo y aplicaciones registradas. |
| Suelo, soporte, producción y biblioteca | `screens/parcel_services.dart` | Originales privados, revisión pendiente, mensajes y lectura, totales y guías descargadas. |
| Guía, registro y confirmación | `screens/work.dart` | Lista preparatoria, registro explícito parcial/completo/no realizado y transacción. |
| Historial y exportación | `screens/work.dart` | Diario por cultivo y CSV compartible. |
| Progreso, desafíos y reconocimiento | `screens/progress.dart` | Hitos reales, puntos y reconocimientos; sin bloquear manejo agronómico. |
| Perfil, edición, preferencias y sincronización | `screens/profile.dart` | Datos propios, avisos internos, cola, salida y eliminación confirmada. |
| Cursos y lecciones | `screens/learning.dart` | Contenido publicado, lecciones y avance de aprendizaje. |

## Agricultor nuevo

Crear cuenta → confirmar correo si está activado → registrar una parcela de café → nombrarla y completar los datos conocidos → ubicar o continuar sin GPS → crear cultivo → Inicio. Los datos desconocidos se conservan como pendientes, sin convertirlos en un riesgo crítico.

## Observación con fotografía

Seleccionar cultivo → Reportar problema → describir lo observado → tomar/elegir foto → revisar fecha y destino → guardar. Con conexión se recibe el identificador del reporte; si falla la red, se muestra el estado pendiente y se conserva para sincronizar. Tras enviarse, se puede consultar orientación descriptiva y solicitar revisión agronómica.

## Labor planificada

Aplicar → crear/abrir tarea → consultar contexto/plan revisado → registrar lo que realmente se hizo → elegir parcial/completada/no realizada → guardar. Abrir una guía o marcar pasos preparatorios no registra automáticamente una aplicación.

## Trabajo profesional

Un administrador registra la cuenta del profesional mediante el flujo normal de cuenta, le asigna rol agrónomo y vincula cultivos. El profesional ingresa en `/panel`, selecciona la parcela asignada y revisa análisis, historial y aplicaciones. Las respuestas aparecen en Soporte de la parcela y las propuestas quedan pendientes de revisión.

## Más especies

Las altas están habilitadas para café. Las parcelas previas conservan su especie, fotografías, tareas, reportes y planes. El catálogo mantiene capacidad de ampliación.

## Sin conexión

Consulta el resumen guardado, descarga planes históricos o guías y registra observaciones o labores sin conexión. Los nuevos cultivos, consultas de clima, mapas remotos y revisiones profesionales requieren red. La pantalla de sincronización muestra pendientes y errores; se puede reintentar o descartar una entrada. No cierres sesión si deseas conservar los pendientes locales.
