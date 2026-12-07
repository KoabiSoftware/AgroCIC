# Verificación de la entrega

## Permisos y publicación de prueba · 6 de diciembre de 2026

- **Administración.** Dos cuentas sintéticas activas abrieron el mismo directorio en Edge y consultaron los mismos usuarios, asignaciones, catálogo, planes, configuración de plataforma, permisos técnicos y auditoría por API. Una editó el perfil de la otra, cambió y restauró su rol, la pausó, la reactivó y retiró su acceso. Se rechazó suspender o retirar el acceso propio desde el directorio. En una transacción local reversible se probó la protección de la última cuenta administradora activa frente a un cambio de rol y una eliminación.
- **Agronomía.** Cada cuenta de prueba pudo consultar sus parcelas asignadas. La primera también consultó su parcela propia en **Mi campo**. Las solicitudes directas de la parcela y el análisis ajenos se rechazaron. En Edge, el agrónomo asignado guardó la revisión de un análisis sintético antes de recibir el permiso de publicación. Administración confirmó el estado validado.
- **Métodos.** Administración concedió el permiso técnico desde el panel y se comprobó la auditoría. La asignación siguió limitando las parcelas. Una versión sintética de un cultivo de prueba pasó de **Borrador** a **En revisión** y a **Publicada** desde la sesión autorizada de Edge. Se rechazaron la publicación directa de un borrador y los intentos de administración y de otro agrónomo sin permiso. El retiro del permiso conservó la asignación y la versión publicada de QA.
- **Entorno.** Se comprobó el piloto real en Supabase alojado mediante una consulta de solo lectura. Su estado sigue como borrador, con las cinco decisiones pendientes. Las transiciones y los cambios de acceso se ejecutaron con datos sintéticos en Docker local. La API ahora devuelve JSON válido cuando el Excel privado falta en un entorno. Pasaron 93 pruebas. La web y la API siguen locales y el APK conserva su dependencia de la API de la laptop.

## Permiso técnico y preparación del piloto de café · 6 de diciembre de 2026

- **Supabase alojado.** Administración concedió `principal_agronomist` a la cuenta confirmada de agronomía. Se verificaron los tres roles y la capacidad con la sesión del agrónomo. La migración `202612060008` registra la concesión en `audit_log` con actor, destinatario y capacidad, en la misma transacción. La comparación de métodos antes y después de conceder el permiso devolvió el mismo estado. `202612060001`, de agenda, sigue aplicada.
- **Revisión técnica.** La sesión de agronomía recuperó el Excel privado, pasó el cotejo de 51 celdas y 15 salidas químicas y guardó `CAFE-QUIMICO-LAMAS-PILOTO-1` en borrador. Las cinco decisiones siguen pendientes. La versión operativa debe cubrir la etapa y modalidad de la parcela y sus datos propios validados. La comparación del panel muestra por separado el ejemplo del Excel y los requisitos aplicables de V1. Las huellas SHA-256 del Excel y el PDF locales coincidieron con las descargas autorizadas de Storage.
- **Datos de entrada y alcance.** Materia orgánica, P y K disponibles, Mg y Ca intercambiables y densidad aparente provienen del análisis. Densidad de plantas y rendimiento objetivo provienen del plan. Los mínimos y máximos de V1 coinciden con el punto comprobado del Excel. Otros valores requieren una versión con alcance y casos sustentados. La diferencia de rendimiento exige una regla para las extracciones de E22:E26, fijadas para 80 qq/ha. La densidad de plantas es el divisor de la salida en gramos por planta.
- **Dependencias.** K en ppm de M14 alimenta B24 y el saldo K31. Q31 toma 138 como entrada fija y produce 328,57 kg/ha de cloruro de potasio en el Excel. C19 multiplica el volumen de suelo a partir de AA13 de 0,20 m y afecta la disponibilidad y el saldo de los cinco nutrientes, junto con las dosis que dependen de esos saldos. El tratamiento de 138, las extracciones y la unidad del quintal, el N derivado, la profundidad y los factores, y la salida de calcio y complemento requieren decisión. La rama orgánica, el recálculo y las referencias tienen revisiones propias.
- **Parcela e informes.** La consulta de la cuenta agricultora desde administración solo encontró la parcela QA de café en producción. Su modalidad está pendiente y su análisis vinculado sigue pendiente de revisión. Las muestras de Lamas y Amazonas permanecen como candidatos a referencia institucional, en borrador, sin dueño, parcela ni ubicación exacta confirmados. Su habilitación territorial requiere procedencia y ubicación verificadas, revisión del informe, autorización de uso y criterios aprobados de representatividad. Para el caso operativo faltan la parcela confirmada, su informe propio y los datos del plan auténticos.
- **Pruebas.** Pasaron 92 pruebas de scripts, web y API, incluidas la auditoría de cambios efectivos, el Excel original y la diferencia entre el valor del caso y la condición de uso de la versión. En Edge, la sesión de agronomía abrió **Suelo y fertilización → Métodos y reglas** y comprobó el borrador y los impedimentos de QA contra Supabase alojado. El recorrido del agricultor queda condicionado a la parcela real, su informe y la versión publicada, con las guías de agenda aprobadas que correspondan.
- **Redmi.** ADB solo detectó un emulador en la comprobación final. El APK de desarrollo 1.0.1 con código 2 sigue disponible con la API local y túnel ADB. Fuera de la laptop se requiere una API HTTPS accesible y un APK configurado para esa URL. La prueba física de corte de API conserva los datos móviles y el punto de acceso.

## Capas del mapa y navegación plegada · 6 de diciembre de 2026

- **Edge y Supabase alojado.** El resumen consultado devolvió dos parcelas con coordenadas y cero muestras ubicadas. Se añadieron dos puntos coincidentes a la respuesta solo en el navegador para verificar el color naranja, los botones de capas, la conservación del mapa y la consulta individual de ambas muestras desde un marcador. La barra plegada mostró Dashboard, Mi campo y Gestionar. Se verificó la apertura de los submódulos y el recorrido a 390 px.
- **Regresión web.** Compilaron Next.js y TypeScript. Pasaron las 11 pruebas web. Esta ronda se limitó al panel web y no requirió una migración.

## Ubicación de cultivos y carga de módulos · 6 de diciembre de 2026

- **Edge y Supabase alojado.** Se abrió Asignaciones por `localhost:3002` y por la dirección LAN. Se retuvo la primera respuesta para verificar que no se mostrara un listado vacío, y al regresar se vieron los acompañamientos ya consultados sin reemplazarlos con el estado de carga. Las consultas se enviaron a la misma dirección de la web. La verificación solo consultó cuentas alojadas.
- **Ubicación.** Se simuló un GPS a 8 m de precisión en Edge. El formulario mostró el punto con sus coordenadas y la sugerencia «Tarapoto, San Martin». En Supabase aislado se guardaron y volvieron a consultar el GPS y la localidad de una parcela sintética. La prueba del catálogo también comprobó Lima, un punto fuera de cobertura y el rechazo de coordenadas inválidas. La posición GPS del navegador requiere un origen seguro.
- **Regresión.** Next.js y NestJS compilaron. Pasaron 90 pruebas de scripts, web y API. Flutter pasó el análisis y las 42 pruebas, incluida una repetición dirigida al selector de ubicación. No se requirieron migraciones adicionales.

## Mapa, submódulos y asignación de planes · 6 de diciembre de 2026

- **Entorno aislado.** Se comprobó que solo administración puede programar Premium. Se probaron fechas inválidas, un inicio futuro, la activación, una solicitud repetida y el vencimiento. La base conservó las parcelas existentes y aplicó el cupo Gratuito a las nuevas altas después del vencimiento. La cuenta recibió un evento Realtime y pudo leer y confirmar su aviso. Otra cuenta no pudo consultarlo. Perfil y directorio devolvieron una URL privada de avatar reutilizada.
- **Supabase alojado y Edge.** `202612060007_timed_account_plans.sql` figura en el historial remoto. En `http://localhost:3002/panel` se comprobó el gráfico al pasar el puntero, los submódulos desplegables, la carga de teselas y la ficha de un punto del mapa, el selector de Recursos en un clic, los avatares y el formulario de vigencia. El aviso se comprobó en el navegador con una respuesta simulada. Las cuentas alojadas se consultaron para esta verificación.
- **Regresión y móvil.** Compilación web correcta, 88 pruebas de scripts, web y API aprobadas. Flutter pasó el análisis y 42 pruebas. ADB no detectó el Redmi para una validación física.

## Planes de cuenta, navegación y Dashboard general · 6 de diciembre de 2026

- **Supabase alojado.** `202612060006_account_dashboard_and_free_plan.sql` figura en el historial remoto. El servicio de NestJS en `4001` ejecutaba una compilación anterior que devolvía `404 Cannot GET /v1/agronomy/dashboard`. Después de reiniciarlo con la compilación actual, el endpoint exige autenticación y el panel de `3002` obtiene los contadores de Gestión y Mi campo.
- **Entorno aislado.** Un agrónomo registró una parcela y un reporte propios y los consultó por separado de sus asignaciones, junto con una labor registrada y una tarea pendiente. Se recibieron eventos autorizados. En un plan Premium de prueba se rechazó el cambio por exceso de parcelas. Tras archivar la sobrante, dos solicitudes mantuvieron Gratuito con una sola entrada de auditoría. También se verificó la eliminación confirmada de una cuenta sintética.
- **Edge.** Se comprobó el encabezado fijo durante el desplazamiento, el logo completo con el control debajo en la barra plegada, los dos accesos del perfil y la vista a 390 px. En la portada se comprobaron ambos botones de planes, y en Premium se comprobó el aviso de la futura pasarela. El editor de imágenes mostró la vista previa de Recursos y habilitó Guardar al elegir una imagen. Las comprobaciones alojadas de cuenta y de imágenes fueron de lectura y vista previa.
- **Regresión.** Pasaron 88 pruebas automatizadas y se compiló la web. La pasarela de pago queda pendiente.

## Dashboard profesional, perfil y biblioteca de imágenes · 6 de diciembre de 2026

- **Supabase aislado y NestJS.** Con dos parcelas sintéticas, el agrónomo vio una parcela, un reporte y una muestra borrador asociados a su asignación. Su sesión recibió eventos de Realtime y solo pudo leer su propia marca de actualización. El administrador vio las dos muestras al filtrar el resumen. El agricultor recibió 403 en el dashboard. Se comprobó la carga WebP, la sustitución con el mismo identificador, el cambio de nombre, el rechazo de bytes inválidos y la foto de perfil con URL firmada.
- **Supabase alojado y Edge.** La migración `202612060005_professional_dashboard.sql` figura en el historial remoto. En la web local conectada a Supabase alojado se verificaron cinco tarjetas y seis meses de actividad, avatares, fondo negro, barra lateral plegada con iconos y perfil con su navegación. También se verificaron la vista previa desde un archivo local, la portada ampliada después de elegir una miniatura y el diseño de Usuarios y roles a 390 px sin desbordamiento horizontal. Durante una espera controlada del resumen se mostró el barrido y, al simular el evento de reconexión, se conservó el contenido visible. El catálogo geográfico solo se solicitó al abrir los filtros. Las comprobaciones del navegador usaron consultas y vistas previas.
- **Compilación y regresión.** Next.js y NestJS compilaron. Pasaron 88 pruebas automatizadas entre scripts, web y API, incluido el cotejo del Excel de Lamas. La vista validada se sirve en `http://localhost:3004/panel` con la API en `http://localhost:4004/v1`. La verificación de 390 px corresponde al navegador web.

## Administración de portada, mantenimiento y APK · 6 de diciembre de 2026

- **Entorno aislado.** NestJS y Supabase Docker comprobaron permisos, mantenimiento y reanudación, sustitución desde Recursos y desde un archivo, rechazo de un archivo que no era APK y rechazo de un código ya cargado. La descarga se ocultó y habilitó, llegó por URL firmada y su SHA-256 coincidió con el APK subido. Una sesión pública recibió los eventos en Realtime.
- **Supabase alojado y Edge.** La migración `202612060004_landing_operations.sql` aparece en el historial remoto. Con la cuenta de administración se verificaron nueve imágenes configurables, el menú de perfil simplificado y los controles de mantenimiento y descarga. La configuración alojada quedó activa, con la descarga deshabilitada y sin APK público. Se simuló una publicación en Edge para comprobar el botón destacado al abrir una actualización.
- **Android.** La compilación de desarrollo `.local/portada-android-20261206/AgroCIC-1.0.1-2.apk` contiene `io.agrocic.app`, versión 1.0.1 con código 2. SHA-256 `F0E72D4CAB37C0DAFB5608D75856A40387DE78133D3C7890F4DA073CF5DEB551`. Verificada con la misma firma que el APK previo de desarrollo y mayor código de versión. Sigue apuntando a la API de Windows mediante el túnel ADB. Pasaron análisis estático y 42 pruebas de Flutter.
- **Pendientes operativos.** El aviso externo requiere configurar Firebase en el servidor y en la compilación Android con permiso de notificaciones. La comprobación física en el Redmi sigue pendiente de la conexión ADB. Fuera de la laptop, se necesita compilar apuntando a la API pública HTTPS y publicar el APK firmado correspondiente.

## Perfil global, portadas y capacitaciones por video · 6 de diciembre de 2026

- **Supabase de pruebas.** Se comprobó que adelantar al final no habilita el marcado, que completar una reproducción simulada sí lo habilita y que un segundo marcado no vuelve a otorgar puntos. Otra cuenta no pudo marcar un video que solo completó el usuario de pruebas. Se editaron y eliminaron portadas, y archivar una capacitación la retiró del catálogo conservando su historial.
- **Supabase alojado.** `202612060003_training_videos_and_resources.sql` figura en el historial remoto. Se comprobaron en Edge los correos de las tres cuentas, el perfil global, el control de la barra lateral, los iconos de acción y las ocho portadas del catálogo. La prueba a 390 px mantuvo la ventana sin desbordamiento horizontal.
- **Estado del reproductor.** Los videos que el propietario permite incrustar pueden acreditar puntos por reproducción validada dentro de AgroCIC. Para videos con reproducción externa obligatoria, se conserva el enlace a YouTube y no se acredita esa reproducción externa. El historial de lecciones permanece en Supabase; las lecciones y sus controles ya no se ofrecen en web ni en Flutter.
- **Android.** `flutter analyze` y 42 pruebas pasaron. APK en `.local/capacitaciones-perfil-20261206/AgroCIC-perfil-capacitaciones.apk`, SHA-256 `1EF40938AFCE985C3474DC14C6F5B1FE6379DC830173ECBE6BEFBB3ACA989D0D`. La prueba en el Redmi queda pendiente de la conexión ADB.

## Usuarios y roles y reproductor de capacitaciones · 6 de diciembre de 2026

- **Entorno aislado.** NestJS y Supabase Docker crearon cuentas de prueba para los tres roles y comprobaron listado, edición, pausa, rechazo de un JWT anterior en PostgREST, reactivación e inhabilitación definitiva desde el panel administrativo. La eliminación retiró la cuenta del listado y conservó la parcela. La sesión administradora recibió seis avisos de actualización por Realtime. Se denegó la gestión a un agricultor. Las cuentas de esta prueba fueron de QA local.
- **Supabase alojado y Edge.** `202612060002_admin_accounts.sql` consta en el historial remoto. En la web, una sesión administradora abrió el listado y el formulario con los tres roles. Se comprobaron las acciones disponibles sin modificar cuentas alojadas. En Capacitaciones se comprobó que una actualización en segundo plano conservó el mismo elemento de la lista. El navegador cargó el iframe embebido con permiso de pantalla completa y mantuvo abierta AgroCIC.
- **Flutter.** Análisis estático sin incidencias y 42 pruebas aprobadas. APK de desarrollo en `.local/capacitaciones-20261206/AgroCIC-capacitaciones.apk`, SHA-256 `89267EF2922087C3AEB42EC0F00320598A8371916EFC2D00412DFAA1685124E8`. La reproducción y pantalla completa en Android físico quedan pendientes porque ADB no detectó el Redmi.

## Despliegue de agenda y preparación del primer piloto alojado · 6 de diciembre de 2026

- **Migración alojada aplicada.** En AgroCIC `xlrlagqgacbwipivqxva`, la simulación identificó únicamente `202612060001_approved_plan_tasks.sql`. Se aplicó por la CLI y el historial remoto muestra `202612060001`. La simulación posterior indica que la base está al día. La migración relaciona tareas y versiones del método sin cambiar cantidades ni asignar muestras.
- **Agenda alojada tras la migración.** La cuenta agricultora de verificación abrió dos veces la agenda de **QA AgroCIC - Parcela de prueba**. La API respondió HTTP 200 y mantuvo cero tareas derivadas de un plan. La parcela no tiene modalidad, densidad ni objetivo registrados en el plan, y su análisis propio de QA carece de revisión vigente. El cálculo devolvió `pending_configuration`, `result: null`. Quedó intacta la verificación aislada que generó una sola labor con guía aprobada, conservó la labor independiente y devolvió el mismo cálculo al repetir la solicitud. Queda por repetir esa prueba positiva con una regla aprobada y un plan real alojado.
- **Web con datos alojados.** En **Suelo y fertilización → Métodos y reglas → Piloto químico de café → Comprobar compatibilidad de una parcela**, Edge mostró los datos registrados de la parcela de QA y las ocho entradas pendientes. El cotejo de parcela devuelve 403 al agricultor y al agrónomo sin permiso técnico. Esta selección es de consulta y no identifica por sí sola un caso real para el piloto.
- **Originales y compatibilidad.** Las copias de `C:\Users\KEY\Downloads\AGROCIC_DOCUMMENTS` se llaman `FORMATO CAFE.xlsx` y `Branliin Bazan Mendoza-.pdf`. Ambas huellas SHA-256 coinciden con los originales descargados de Storage privado. Cotejo Excel de 51 celdas y 15 salidas químicas comprobadas. Los registros `LAMAS-20260728-M01` y `AMAZONAS-20260409-M01` carecen de propietario y parcela confirmados. Los datos transcritos de Amazonas difieren en materia orgánica (1,98 % frente a 2,15 %), fósforo (6,56 frente a 6,12 ppm), potasio disponible (132,2 frente a 136,5 ppm) y densidad aparente (1,27 frente a 1,28 t/m³). El segundo informe no entra en el alcance exacto de la propuesta de Lamas. Si la parcela real difiere en otros insumos o en densidad de plantas o rendimiento objetivo, el agrónomo necesita otro alcance y casos comprobados para esos valores.
- **Pendientes para el cálculo alojado.** Administración y el propietario deben confirmar la cuenta agricultora, la parcela y el código del informe que corresponde realmente a esa parcela. El agrónomo designado y habilitado debe cotejar y publicar la versión operativa. En la base alojada hay cero métodos operativos publicados. Los parámetros agronómicos pendientes aparecen junto a la evidencia ya documentada en el panel. La modalidad orgánica, la configuración territorial y el recálculo posterior se tramitan por separado. Para las tareas derivadas se necesita además una regla de agenda con guía aprobada para la versión del método.
- **APK y alcance operativo.** ADB aún no detecta el Redmi. El APK del apartado siguiente sigue listo para instalar y probar conservando registros. El cambio de esta ronda afecta al panel, la API y Supabase. El APK de desarrollo usa la API local de Windows por `adb reverse`. Para uso fuera de la laptop se requiere una API HTTPS accesible desde el teléfono y una compilación que apunte a ella.

## Piloto de fertilización química de café · 6 de diciembre de 2026

### Alcance y bloqueos reales

- Se conservaron los originales privados y la procedencia de `FORMATO CAFE.xlsx` y `Branliin Bazan Mendoza-.pdf`, copias disponibles sin el sufijo «(2)». `LAMAS-20260728-M01` y `AMAZONAS-20260409-M01` siguen en borrador, sin titularidad o parcela comprobadas. El PDF de Amazonas es el respaldo de su propia muestra; sus datos nunca se asignaron a la parcela de Lamas ni a cuentas de QA.
- La propuesta `CAFE-QUIMICO-LAMAS-PILOTO-1` está disponible en **Métodos y reglas**. Usa exclusivamente café en producción, modalidad química, análisis propio validado, y los valores exactos del caso con 80 qq/ha y 3333 plantas/ha. Reproduce 15 salidas del cálculo inicial con información explícita de CaO y el complemento. Q33 queda vacía en el original. T33 a cero requiere la decisión técnica prevista. El tratamiento de Q23/T23 pertenece a la rama orgánica. El pH de A18, el recálculo posterior y las referencias territoriales se revisan por separado.
- Con la clave de servicio operativa, `pending_configuration` puede deberse a modalidad ausente, método operativo sin publicar, etapa fuera de alcance o datos del análisis propio y del plan insuficientes. Sin la clave de servicio, el RPC anterior devuelve pendiente y NestJS identifica el bloqueo de configuración. El caso sintético demostró que, con los requisitos completos, la API pasa por `ready_to_calculate` y guarda `calculated` al recibir la solicitud. El cálculo real queda pendiente mientras falten la aprobación de la versión operativa aplicable y el análisis propio con titularidad validada.

### Comprobaciones en Supabase Docker

- Con un **informe sintético sin original ni vínculo real**, se reprodujeron los valores numéricos del escenario de Lamas, se rechazó la publicación con decisiones incompletas y se comprobó `ready_to_calculate` después de la aprobación sintética. La solicitud del agricultor guardó un resultado de 15 salidas, ocho entradas con unidades, el análisis, el método y la revisión de plan. Una solicitud idéntica devolvió el registro anterior y una cuenta ajena quedó excluida.
- Una regla de agenda aprobada por separado produjo una sola tarea al guardar el cálculo. Se recuperaron sus pasos y la ilustración. La labor independiente quedó disponible incluso antes del cálculo. Las decisiones, cuentas, resultados y tareas de esta prueba permanecieron en el entorno aislado.

### Web, Flutter y Supabase alojado

- En Edge contra Supabase de QA, el agricultor abrió el plan guardado y vio la muestra de origen y las unidades. En Edge contra Supabase alojado, administración abrió la propuesta, las fórmulas y la comparación. Se comprobó que administración no puede publicar la propuesta y que el acceso al cotejo se deniega al agrónomo sin permiso técnico y al agricultor.
- En Supabase alojado se confirmaron **cero métodos operativos publicados**. La parcela en producción de la cuenta de verificación muestra `modality_missing` y `own_analysis_unavailable`. `reference_criteria_pending` explica el estado de la alternativa territorial. Seleccionar la modalidad permite identificar el método que debe estar publicado. La solicitud sigue en `pending_configuration` con `result: null`. Las dos muestras reales conservan su documento original privado y la vinculación sin confirmar. El permiso técnico de la cuenta de agronomía de prueba permaneció desactivado. No se guardó ni publicó el borrador real en la base alojada.
- `202612060001_approved_plan_tasks.sql` se aplicó primero a Supabase Docker. La primera simulación del alojado señaló únicamente esa migración; su aplicación remota se comprobó en el apartado de despliegue. La agenda vinculada a un cálculo guardado se habilita por regla aprobada. Publicar el método y validar la muestra propia son operaciones independientes.
- Pasaron la comprobación de tipos, 87 pruebas npm (7 de scripts, 11 de web y 69 de API con el Excel real) y `flutter analyze` con 42 pruebas Flutter. Las pruebas de Flutter incluyen la consulta del resultado guardado con su procedencia y unidades y la recuperación de fichas descargadas cuando vuelve la API.

### APK del piloto y pendientes de validación física

- Compilación de desarrollo en `.local/soil-validation/AgroCIC-piloto-fertilizacion-arm64.apk`, paquete `io.agrocic.app`, versión `1.0.0+1`, SHA-256 `8ED1BEE48471D4FB25090DA315612A788A84CD9C63940BF7DABC70DFA597D3D0`. Usa `http://127.0.0.1:4001/v1` mediante el túnel de la API de Windows. La huella identifica esta compilación del árbol de trabajo sobre `b3365d2`.
- `adb devices -l` y el descubrimiento inalámbrico no encontraron el Redmi. Quedan pendientes la instalación conservando los datos, las fichas y descargas en el Redmi, y la sincronización web y móvil al interrumpir y restaurar solo el acceso a la API. Los datos móviles y el punto de acceso permanecieron activos durante la revisión. El recorrido real análisis → método → plan → agenda requiere el método publicado, la parcela compatible y el análisis propio revisado. Las tareas derivadas requieren además una guía aprobada y la migración de agenda.

## Cierre técnico de suelo y fertilización · 6 de diciembre de 2026

### Local y Supabase Docker

- En Edge, la vista previa detectó una fila Excel sin código. Se completó en la pantalla, se importó, se abrió la ficha desde el resultado, se comprobó el punto en el mapa y se guardó una corrección con su motivo. La revisión anterior quedó en el historial y el filtro por código devolvió una sola muestra. Estas comprobaciones completan el recorrido en el navegador sobre las pruebas anteriores de múltiples localidades, idempotencia y Realtime.
- Por la API de QA, se volvió a consultar un análisis propio validado y su original después de retirar las coordenadas y la altitud de la parcela de prueba. El método sintético conservó el resultado `15` porque solo requería fósforo. Una parcela sin análisis propio y sin ubicación quedó con `missing_data` y el motivo de referencia no evaluable. Una cuenta ajena obtuvo `404` al intentar consultar el original. Después de registrar una aplicación parcial, el recálculo de esa parcela quedó en `pending_configuration`, con `result: null`, y el valor anterior de `15` siguió en el historial.
- Se corrigió un fallo de Flutter en la recarga de análisis y planes. En una prueba de widget se guardó una ficha para consulta sin internet, se simuló la caída de la API y se leyó la copia local. Al restaurar la API y volver a la app, la ficha pasó de revisión pendiente a datos validados y reapareció la acción para abrir el original. `flutter analyze` y las 41 pruebas de Flutter pasaron.
- La comprobación de tipos de web y API pasó. `npm test` pasó 7 pruebas de scripts, 11 de web y 66 de API con el Excel real incluido.

### Supabase alojado

- En el panel se consultaron ambas muestras reales, sus originales privados y sus motivos de revisión, vinculación y ubicación pendientes. Los solicitantes impresos se muestran en la ficha autorizada, separados de la cuenta propietaria, que sigue sin confirmar. Las muestras continúan en borrador y sin parcela ni coordenadas verificadas. El informe de Amazonas requiere comprobar, además, la unidad de CIC.
- **Metodología de café · Caso Lamas** recuperó el original privado por su huella y cotejó 51 de 51 celdas, incluidas las ramas orgánica y química. La vista relaciona los vacíos, los valores fijos y las variables con la salida afectada. El administrador pudo abrir el cotejo; el acceso directo se denegó a la cuenta de agronomía sin permiso técnico y al agricultor. La cuenta existente de agronomía de prueba figura en la lista de administración con el permiso desactivado. No se modificaron los permisos ni las migraciones aplicadas.
- **Cálculo inicial real.** La consulta del agricultor sigue devolviendo `pending_configuration` y `result: null`. Para activarlo, el agrónomo designado con permiso técnico debe publicar para café y la modalidad elegida una versión operativa que defina etapas, variables, unidades, fórmulas y condiciones, con casos de prueba que coincidan con los resultados aprobados. La parcela también necesita los insumos que esa versión exija, incluido un análisis propio revisado suficiente o una referencia elegible.
- **Recálculo y referencias.** Las reglas para aplicaciones reales posteriores y sus casos esperados habilitan el recálculo. Los criterios territoriales publicados y las muestras habilitadas con ubicación, altitud y calidad verificadas permiten usar referencias. Ambas decisiones se tramitan por separado del cálculo inicial con análisis propio.

### Android físico

- ADB y el descubrimiento inalámbrico mDNS no mostraron un Redmi. Quedan pendientes la instalación, la apertura del original y la comprobación de Realtime entre web y teléfono físico. Los datos móviles y el punto de acceso no se tocaron. Para reanudar, abre **Opciones de desarrollador → Depuración inalámbrica** en el Redmi desbloqueado y comprueba la dirección y el puerto de depuración vigentes. Si la laptop ha perdido el emparejamiento, usa **Vincular dispositivo con código** e introduce el código localmente.
- El APK de esta ronda se compiló y guardó en `.local/soil-validation/AgroCIC-suelo-cierre-arm64.apk`, con SHA-256 `89FC6F86295174B2297F45A0E203B7AFD1523996E0D828A6E8DB9285DA52AC19`. Usa `http://127.0.0.1:4001/v1` y el túnel ADB de la API de Windows.

## Marca de AgroCIC · 5 de diciembre de 2026

La landing, la web autenticada y Flutter usan el emblema a color entregado por el propietario. Los iconos de instalación se generan con la variante plana y el fondo crema. `npm run check:assets`, las dos pruebas del launcher, las 11 pruebas web y las 40 pruebas Flutter pasaron. En Edge se abrieron la landing y el ingreso con el logo y los iconos de la pestaña y de inicio. El APK local de Android está en `.local/agrocic-brand/AgroCIC-logo-arm64.apk` y su SHA-256 es `566A7C6B26C26B6AACB22D58DC3FDB6C451936DDF9F03F0A0A8B40FCF6B163EB`. La prueba en el Redmi queda pendiente porque ADB no detectó un dispositivo.

## Suelo y fertilización · 5 de diciembre de 2026

### Fuentes reales y procedencia

- En `C:\Users\KEY\Downloads\AGROCIC_DOCUMMENTS` y `C:\Users\KEY\Desktop\AGROCICC_DOCUMENTACION` se localizaron las copias `FORMATO CAFE.xlsx` y `Branliin Bazan Mendoza-.pdf`. Las copias de ambas carpetas coinciden por SHA-256. En esas ubicaciones los nombres no llevaban «(2)». Los originales permanecen en sus carpetas y en el bucket privado `agrocic-soil` de AgroCIC.
- `LAMAS-20260728-M01` quedó como borrador de referencia para Tabalosos, Lamas, San Martín. Se verificaron 14 celdas de la vista previa y las pruebas de ambas ramas. D14 da 26,5 % de limo, B22 17,3376 kg/ha y K22 −150,7824 kg/ha. D21 y E22:E26 corresponden al ejemplo de 80 qq/ha; C19, AA13 y S39 conservan 1,28 t/m³, 0,20 m y 3333 plantas/ha. Q23 queda vacía, T23 devuelve cero y Q24/Q31 usan 138. La parcela y el punto exacto están pendientes.
- `AMAZONAS-20260409-M01` quedó como borrador. Se cotejó la imagen de la p. 1 y la API guardó el PDF, el texto extraído y la transcripción propuesta. Contiene pH 5,34, CE 219,5 µS/cm, materia orgánica 1,98 %, fósforo 6,56 ppm, K disponible 132,2 ppm y K intercambiable 0,3 meq/100 g. N 0,1 % y 0,0891 %, y Na 0,2 y 0,15 meq/100 g, conservan su tabla de procedencia. Se excluyeron los umbrales de interpretación de la tabla inferior. La unidad de CIC, la relación con la parcela y la zona, hemisferio y datum UTM siguen pendientes.

### Comprobaciones locales

- `npm run typecheck` pasó en la web y la API. `npm test` ejecutó 6 pruebas de scripts, 11 de web y 65 de API, con el XLSX real habilitado para el cotejo. `flutter analyze` pasó y `flutter test` ejecutó 40 pruebas. Las pruebas de PostgreSQL aislado cubrieron conservación de revisiones, aislamiento de propietarios y agrónomos, permisos técnicos, muestras QR, actualización de métodos y preservación de los cálculos anteriores.
- Con Next.js y NestJS conectados al Supabase Docker de QA, se corrigió un XLSX con una fila inválida y se guardaron tres muestras en dos localidades, con dos fechas en una misma localidad. El reintento devolvió los tres identificadores existentes. Se conservó un cero medido, se dejó un punto exacto pendiente y un GeoJSON vinculó un punto y señaló otro sin vínculo. Un PDF anonimizado quedó extraído y validado por el agrónomo asignado. El propietario pudo abrir el original, y una cuenta ajena quedó excluida.
- Los criterios, cultivos de prueba y umbrales sintéticos se mantuvieron en QA. La API devolvió análisis propio utilizable, referencia elegible, parcela lejana sin referencia y criterios sin configurar. Las pruebas aisladas cubrieron referencia débil, altitud faltante, exclusiones, antigüedad y calidad. Se publicó una versión local con salida 10 y se conservó tras publicar la siguiente con salida 15. El sistema pidió revisión del plan y enlazó el nuevo cálculo con el anterior.
- En Edge con Next.js de QA se abrieron las tres pestañas, la ficha y la vista previa privada, los resultados revisados y las versiones. El listado se actualizó por Realtime desde una escritura de otra sesión. Se interrumpió únicamente la red del navegador mediante DevTools y se comprobó que al restaurarla se recuperó la muestra pendiente. El punto de acceso del Redmi permaneció activo.

### Supabase alojado y Android

- El historial del proyecto `xlrlagqgacbwipivqxva` y la simulación identificaron solo dos migraciones nuevas. Se aplicaron `202612050001_soil_management.sql` y `202612050002_managed_soil_methods.sql` y se reconcilió el historial. No se ejecutaron el bootstrap, un reinicio de base ni la carga de datos sintéticos en el proyecto alojado.
- La API de Windows consultó las dos muestras reales, comprobó los filtros y recuperó ambos originales vía URL firmada con el mismo SHA-256 del archivo local. El reintento del libro mantuvo el mismo registro. La cuenta de agricultor quedó excluida del original de Amazonas y su parcela respondió `pending_configuration` con `result: null`. La cuenta de agronomía utilizada carecía del permiso de publicación técnica. Quedó pendiente cargar una propuesta metodológica desde una cuenta autorizada. Esta ronda no publicó métodos ni habilitó referencias reales.
- En Edge, con el panel local conectado a Supabase alojado, se abrieron el resumen, la ficha real de Amazonas, la vista privada del original y la pestaña de métodos.
- Se compiló el APK ARM64 de desarrollo con firma local en `.local/soil-validation/AgroCIC-suelo-20261205-arm64.apk`. Su SHA-256 es `561A8F26F5E303BC8C4DA9CDFD78F5C9137EE0A4C9896E8254261F036405B1CE`, usa `http://127.0.0.1:4001/v1` y requiere un túnel ADB para llegar a la API de Windows. El Redmi no apareció en ADB y la instalación y validación en el equipo físico quedan pendientes.

### Confirmaciones necesarias

- **Titularidad, vínculo con parcela y coordenadas exactas.** Permiten asociar las muestras reales y habilitar su visualización en el mapa. Para Amazonas también se requieren zona, hemisferio y datum UTM, y confirmar la unidad de CIC.
- **Permiso técnico y método aprobado por modalidad y etapa.** Permiten cargar, comparar y publicar versiones. Decide el tratamiento de Q23/T23, del literal 138 en Q24/Q31, del N reportado frente al calculado, las unidades de K, los umbrales de pH y el redondeo. Confirma qué parámetros del caso de 80 qq/ha, 3333 plantas/ha y 0,20 m pueden generalizarse. Los casos de aplicación parcial, omitida y con sustitución desbloquean el recálculo de la dosis con historial de aportes.
- **Criterios territoriales y expedientes.** Los límites de distancia, altitud, vigencia, calidad y exclusiones, el comportamiento de la referencia débil y los expedientes con identificadores GeoJSON comprobados desbloquean la selección referencial para parcelas reales. Una localidad registrada solo indica que hay una muestra cargada.
- **Aplicación de correcciones.** La decisión sobre notificación o aceptación por el agricultor define la puesta en vigor de los cambios que afecten planes activos. La nueva versión y el historial quedan disponibles para revisión.

## Cierre de guías, agenda y capacitaciones

La ficha de **Comenzar** usa la versión de la regla que originó la labor. El agrónomo principal puede subir una ilustración WebP con texto alternativo al borrador y revisarla en la web antes de aprobar. La aprobación conserva sus pasos, motivo e ilustración. Flutter descarga la guía por cuenta y versión y la vuelve a mostrar desde la memoria del dispositivo si la API queda inaccesible. Una guía sin imagen sigue mostrando el motivo y los pasos. El APK QA permite programar dos avisos acelerados desde una labor de prueba. En una compilación normal el primer aviso sigue anclado a las `00:00` de `America/Lima`.

### Escenarios en Supabase local aislado

La API QA usó `http://localhost:4312/v1`, la web QA el puerto `3302` y Supabase Docker el puerto `55321`. Las cuentas, reglas y capacitaciones de esta sección son sintéticas. Las parcelas del lote `a3b427` usaron un borrador con fecha de trasplante del 3 de diciembre de 2026. Se cerró la sesión del agrónomo antes de evaluar las agendas con cada agricultor.

| Parcela QA | Respuesta comprobada de la agenda |
| --- | --- |
| **QA Hoy**, vivero | Una labor ordinaria para el 3 de diciembre con motivo, dos pasos y una ilustración WebP de prueba. |
| **QA Sin labor hoy**, producción | Agenda evaluada, sin labor el 3 de diciembre. Próxima labor el 5 de diciembre. La versión de guía prescinde de ilustración. |
| **QA Revisión y tarea**, cosecha | Una recomendación se envió a revisión individual. La labor ordinaria del 3 de diciembre siguió disponible. |

Los tres casos conservaron `pending_configuration` con `result: null` para el cálculo. Flutter comprobó el mensaje de día sin labores cuando la agenda ordinaria ya fue evaluada y la apertura de **Comenzar** aun cuando hay una revisión pendiente.

### Capacitación de prueba en la web

En Edge, el administrador configuró **Registrar labor sin tarea** para otorgar `38` puntos, creó **Nivel QA 7a69f8** con umbral `48` y publicó **Clase QA 7a69f8** con un enlace de YouTube. En **Aprender**, el agricultor de **QA Hoy · a3b427** tenía `10` puntos y vio la clase bloqueada, con `38` puntos por completar. La API del curso también denegó el acceso directo mientras estuvo bloqueado. Desde **Historial → Registrar labor** guardó una actividad sintética, alcanzó `48` puntos y abrió la capacitación. El enlace abrió YouTube en otra pestaña. Se comprobó la apertura del enlace y la conservación del saldo. Reenviar el UUID `28dcec64-6905-40ce-9986-3392bda1e94a` dejó una sola actividad y el mismo saldo de `48` puntos.

Evidencias locales del navegador: `.local/campo-admin-puntos-7a69f8.png`, `.local/campo-clase-bloqueada-7a69f8.png` y `.local/campo-clase-desbloqueada-7a69f8.png`. Los IDs de parcelas, reglas, tareas y capacitación se guardaron en `.local/campo-guia-qa-result.json`.

### Supabase alojado y teléfono

- **Supabase alojado.** `202612030004_versioned_task_guides.sql` se aplicó y quedó registrada en `xlrlagqgacbwipivqxva`. Se comprobó que existe la función de ilustraciones y que el proyecto alojado conserva cero ilustraciones y cero reglas con prefijo `qa-`. Al reiniciar la API de Windows en `4001`, disponibilidad devolvió HTTP 200 y la guía devolvió HTTP 401 sin sesión. Las pruebas funcionales de las nuevas guías y escenarios de agenda se ejecutaron con Auth y PostgreSQL en el Supabase de Docker.
- **Redmi 14C.** ADB inalámbrico identificó el modelo `2409BRN2CL` y creó los dos túneles QA. Los dos intentos iniciales devolvieron `INSTALL_FAILED_USER_RESTRICTED`. La instalación posterior por USB y los resultados físicos están registrados en la actualización del 4 y 5 de diciembre.
- **APK QA actual.** `.local/mobile-guias-20261203/AgroCIC-guias-qa-arm64.apk`, SHA-256 `636D1A17726BC974D53AD3C2B1CE25DD6B40058F3CA0658D486E69A02FC2E777`. La configuración QA requiere `adb reverse tcp:4312 tcp:4312` y `adb reverse tcp:55321 tcp:55321` para acceder a los dos servicios locales. La versión de Android es ARM64 con certificado de desarrollo.

Pasaron `npm run typecheck`, `npm test` con 76 pruebas (6 de scripts, 11 de web y 59 de API y PostgreSQL), `flutter analyze` y `flutter test` con 37 pruebas. Las cuatro pruebas Flutter de esta ronda cubren la guía WebP descargada sin conexión, la ficha sin imagen, la agenda evaluada sin labor de hoy y una tarea abierta cuando existe una recomendación por revisar.

### Actualización física del 4 y 5 de diciembre de 2026

ADB por USB detectó el Redmi 14C (`2409BRN2CL`). `adb install -r` devolvió `Success` y actualizó el paquete `io.agrocic.app` sin desinstalarlo ni borrar sus datos. Android informó `versionName=1.0.0`, `versionCode=1` y `lastUpdateTime=2026-12-04 21:54:49`. El SHA-256 de `base.apk` en el teléfono coincidió con el del APK QA de esta entrega (`636D1A17726BC974D53AD3C2B1CE25DD6B40058F3CA0658D486E69A02FC2E777`). ADB abrió `.MainActivity` y Android la identificó como actividad activa.

Se verificó el inicio de sesión y el rol de las tres cuentas indicadas (agricultor, agrónomo y administrador) en Supabase alojado. Las mismas identidades, con los mismos identificadores de Auth, quedaron disponibles en el Supabase local aislado para probar el APK QA. Se preparó la parcela **QA Redmi · 20261204** para el agricultor, con una guía ilustrada y una guía sin imagen. La respuesta de cálculo de la parcela de prueba devolvió `pending_configuration` con `result: null`.

#### Prueba aprobada de pérdida de acceso a la API

La laptop usa el punto de acceso del Redmi. El recorrido que se da por validado mantuvo activos los datos móviles y la conexión compartida.

1. Se retiró el reenvío USB hacia la API QA con `adb reverse --remove tcp:4312`. Se comprobó su ausencia con `adb reverse --list` y una solicitud desde el teléfono a `127.0.0.1:4312` devolvió `Connection refused`.
2. El agricultor guardó una observación con dos fotos y el resultado de sus labores. El Redmi mostró **Guardado en este dispositivo** y **Pendiente de sincronización**. Supabase QA conservaba únicamente el reporte conectado y cero labores antes de restaurar el acceso.
3. Se restablecieron los reenvíos con `adb reverse tcp:4312 tcp:4312` para la API y `adb reverse tcp:55321 tcp:55321` para Supabase QA. Después se pulsó **Intentar sincronizar** en el Redmi y se verificaron los registros guardados y los puntos en el servidor.

La comprobación adicional con Wi-Fi y datos móviles completamente apagados queda para cuando la laptop disponga de otra conexión o se coordine un recorrido manual. La prueba de pérdida de acceso a la API conserva su resultado aprobado.

#### Resultados de la ronda

- **Banner y dos capturas físicas.** El agricultor entró por **Mi cultivo**, seleccionó **Amarillamiento**, añadió un comentario y tomó dos fotos desde la cámara del Redmi en el mismo formulario. La revisión mostró dos adjuntos. Se guardó y se volvió a abrir **Tu observación** en el teléfono. En Supabase QA quedó un solo reporte (`8677b5f6-a6bd-4684-a4f9-2da05f4b87e7`). Edge abrió el reporte con el mismo comentario y ambas imágenes cargadas, y la API confirmó que las dos descargas privadas devolvían HTTP 200. El saldo subió de 10 a 40 puntos por el primer reporte.
- **Guías descargadas en el Redmi.** Desde **Aplicar → Comenzar**, se abrieron **QA Inspección Hoy · a3b427** y **QA Redmi guía sin imagen** con conexión y se volvió a entrar a ambas sin acceso a la API. La primera volvió a mostrar el WebP, el motivo y el encabezado de pasos de la versión 1. La segunda mostró su motivo y pasos completos sin imagen. Se guardaron las evidencias `.local/campo-redmi-guia-webp-sin-red.png` y `.local/campo-redmi-guia-sin-imagen-sin-red.png`.
- **Recepción y apertura de un aviso en el Redmi.** Con los permisos de notificación y alarmas exactas habilitados, Android entregó el primer aviso acelerado de **QA Inspección Hoy · a3b427**. Al pulsarlo abrió el detalle de esa tarea en **QA Redmi · 20261204**. La primera labor quedó en cola con el mensaje **Guardado en este dispositivo → Pendiente de sincronización**. El primer horario operativo sigue en las 00:00 de Perú.
- **Cola y sincronización física.** Con los datos móviles activos y el puerto QA inaccesible (`Connection refused`), el Redmi guardó en cola la observación **Manchas en hojas o frutos**, con dos capturas nuevas y el comentario «QA Redmi fotos sin acceso a la API». Antes de reanudar el túnel, Supabase QA seguía mostrando únicamente el reporte conectado y cero labores. Al tocar **Intentar sincronizar** quedaron el reporte `c171fb7b-5b6d-4dc8-9050-5392ea0149bb` con dos descargas privadas HTTP 200 y dos labores distintas, una por cada tarea QA. Se reabrió ese reporte en el historial del Redmi y se comprobaron la condición y el comentario. Se reenviaron dos veces los UUID del reporte y de la labor `69e0a740-3a18-4191-a89e-a37c6ecbff98`. Se conservó una fila por UUID, los dos adjuntos y el único asiento de 20 puntos de la primera tarea. El saldo pasó de 40 a 60 puntos y desbloqueó **Clase QA 7a69f8**.
- **Cancelación sin acceso a la API.** Para **QA Redmi guía sin imagen**, Android programó dos avisos y entregó el primero. Al pulsarlo abrió el detalle de la tarea y la parcela correctas. Se guardó el resultado en la cola del Redmi. El historial de eliminación de alarmas de Android registró `Reason=alarm_cancelled` a las `00:50:26` para el receptor de AgroCIC, antes del vencimiento del segundo aviso. El resultado se sincronizó como `aab8a0e5-cde3-4eb0-b963-f139de6a4918`.
- **Cancelación con acceso a la API.** En **QA Redmi aviso conectado**, Android entregó un aviso y abrió su tarea en la misma parcela. Se reprogramó la prueba y se guardó el resultado con los túneles QA activos. AgroCIC mostró **Registro guardado**, Supabase QA devolvió la labor `2959f88b-6db5-4a71-8a9b-ecfd25f37267` y Android dejó dos entradas de cancelación a las `01:25:16` para los avisos que acababa de programar. La ventana flotante de YouTube había cubierto parte del botón durante el primer intento. La comprobación se repitió usando la parte visible del botón.
- **Capacitación en el móvil y en la web.** La misma cuenta mostró **60 puntos · Nivel QA 7a69f8** en el Redmi y en Edge. En el Redmi se abrió la ficha de **Clase QA 7a69f8** y Android abrió el enlace en YouTube. Al volver a la biblioteca móvil, el saldo seguía en 60. Edge también abrió la observación sincronizada con su comentario y las dos fotografías.

#### Decisiones que siguen abiertas

- **Agrónomo principal.** Aprobar las reglas por etapa, los pasos y las ilustraciones para activar la agenda de campo con contenido real. Aprobar las fórmulas, unidades, conversiones y casos de recálculo para habilitar dosis y ajustes según lo aplicado. Hasta entonces, el cálculo real sigue en `pending_configuration` con `result: null`.
- **Cliente.** Confirmar cuándo se aplican las correcciones individuales, la repetición de avisos y el catálogo real de capacitaciones con sus niveles y puntos. Eso permite aplicar las correcciones al plan, fijar la frecuencia operativa y publicar las clases definitivas. Siguen pendientes las condiciones de Premium, el protocolo del laboratorio, el Excel financiero y la equivalencia del quintal, y las condiciones de patrocinio para habilitar esas operaciones.
- **Cliente y equipo agronómico.** Entregar los expedientes y GeoJSON de San Martín y aprobar los criterios geográficos y de calidad para habilitar análisis referenciales. Aportar casos consentidos de campo para evaluar las orientaciones de IA. [Acuerdos y entregables del MVP](MVP_CAFE_20261201.md#confirmaciones-para-continuar)

## Recorrido de campo del 3 de diciembre de 2026

Se reutilizaron los banners y sus categorías, el formulario de reportes, el almacenamiento privado, la cola de actividades, los borradores de plan, los permisos por parcela, la revisión profesional y el catálogo de YouTube. Se integraron en Flutter el formulario compartido por banners y cámara, las fotos y seguimientos, el historial por fecha, la personalización del plan, la agenda, los avisos locales y la vista de puntos. En la web se incorporaron los detalles compartidos del reporte y los paneles de reglas de campo y recompensas. La API y Supabase reúnen el historial autorizado, evalúan reglas y mantienen los identificadores de cada envío.

Las carpetas `C:\Users\KEY\AGROCICC_DOCUMENTACION` y `C:\Users\KEY\Downloads\archivos_AGROCIC` no estaban disponibles en estas sesiones. Se usó la transcripción y trazabilidad ya cotejada en [MVP de café](MVP_CAFE_20261201.md) para conservar los acuerdos y las cifras de Lamas y Amazonas.

| Recorrido | Evidencia de esta ronda |
| --- | --- |
| Banners, visita y fotos | PostgreSQL aislado conservó una visita por la mañana y una observación por la tarde con el mismo día local. El registro sin fotos se guardó íntegro. Se adjuntaron dos fotos al otro reporte y se repitió cada solicitud sin duplicarlas. Flutter probó una interrupción en la segunda foto y repitió solo esa foto bajo la cuenta correcta. Las pruebas usan metadatos de almacenamiento y una API simulada en el teléfono. |
| Historia y antecedentes | PostgreSQL aislado rechazó un seguimiento y una foto de otra cuenta o parcela. Conservó hora de observación y recepción por separado. Flutter consulta reportes por día y vuelve a abrir metadatos descargados cuando la API no responde. La foto original privada de un reporte previo necesita conexión para pedir su URL firmada. |
| Plan y aplicaciones | Flutter integra crear, continuar y personalizar, separa variedad y edad, trasplante, prefloración, última aplicación y densidad. PostgreSQL conservó `g/planta`, plantas tratadas, hectáreas tratadas y un producto desconocido. La captura de un borrador de principio a fin con fotografías reales y dos clientes sigue pendiente de una instalación de pruebas conectada. |
| Reglas y avisos | PostgreSQL aislado comprobó la autorización exclusiva del principal, el dato faltante, dos labores independientes en una fecha, una labor con requisito previo, el cambio de vivero a producción y una revisión individual. Flutter comprobó el cálculo de la medianoche y las repeticiones en Lima. Quedan por comprobar en Android la entrega, apertura, reprogramación y cancelación reales. Los nuevos avisos se preparan al actualizar la agenda desde el teléfono. |
| Puntos y clases | PostgreSQL aislado confirmó el bloqueo de enlaces y lecciones antes del nivel, acreditación única de una tarea con reintentos y posterior cierre, apertura al llegar al nivel y conservación del saldo. |
| Asistente aislado | NestJS verificó «Ayer hice una aplicación parcial en El Mirador», la fecha de Lima y el rechazo de una parcela ajena. El proveedor simulado devolvió una imagen poco clara y después HTTP 429. La orientación de respaldo siguió disponible. |
| Supabase alojado con Auth y Storage | Con dos cuentas desechables y dos parcelas sintéticas se comprobó una visita sin novedades y un reporte separado en el mismo día, la ausencia de eventos en el día intermedio y la fecha de observación anterior a la recepción. El reenvío dejó un solo reporte con la opción, la nota y dos adjuntos únicos. El dueño descargó ambos WebP con URLs firmadas. La otra cuenta recibió una denegación para el reporte, las fotos y el asistente. Los datos y archivos de la prueba se retiraron al finalizar. |
| Web autenticada | En Edge se inició sesión como el agricultor de prueba, se abrió **Reportes**, se encontró una sola fila para la observación reenviada y se comprobó que el detalle mostraba la nota y las dos imágenes efectivamente cargadas. La web se ejecutó en el puerto `3002`, que ya figuraba entre los orígenes admitidos por la API de Windows en `4001`. |
| Historial, plan y agenda alojados | La orientación recuperó el antecedente pertinente de la parcela y su fecha, junto con un seguimiento. Excluyó el antecedente de la otra cuenta. Se volvió a consultar el borrador con densidad, prefloración y última aplicación separadas. Un reintento conservó una sola labor en `g/planta`, hectáreas tratadas y el saldo de puntos. La API sirvió el catálogo de clases, propuso el borrador de aplicación parcial y consultó la agenda real. La solicitud alojada de cálculo devolvió `pending_configuration` con `result: null`. La aprobación y ejecución de reglas con casos sintéticos de varias etapas se verificó en PostgreSQL aislado. |
| OpenAI desde la API local | NestJS en el puerto `4001` respondió con sesión válida y denegó la consulta sin sesión. El proveedor devolvió una señal y una pregunta a partir del reporte, un antecedente de la misma parcela y dos imágenes sintéticas. Marcó las imágenes como poco claras. Se usó un modelo preentrenado con contexto. Las guías existentes se presentan por separado. No hubo entrenamiento propio ni validación agronómica de la calidad de las respuestas. |
| Redmi 14C | ADB no detectó un dispositivo conectado ni anunció servicios inalámbricos. Quedan por comprobar en esta compilación el recorrido del banner con cámara o galería, la cola tras un corte real de red, el guardado desde el dispositivo y la entrega, apertura y cancelación de avisos. Los resultados físicos de noviembre corresponden a su compilación anterior. |

Resultados locales. `npm test` completó 75 pruebas, incluidas 6 de scripts, 11 de web y 58 de API y PostgreSQL aislado. La prueba adicional cubre la regresión detectada en Supabase, donde el objeto se cargaba pero la escritura de sus metadatos devolvía HTTP 403. La API ahora usa el permiso de inserción existente y admite el conflicto esperado de un reintento sin cambiar RLS. `flutter test` volvió a pasar 33 pruebas y `npm run typecheck` volvió a pasar. `flutter analyze` pasó en la ronda de implementación. El APK ARM64 QA está en `.local/mobile-campo-20261203/AgroCIC-campo-qa.apk` y su SHA-256 es `E892D109600687E0E84EFD0B9AD409F9547C6A712B694D59588561EDEF315799`. La corrección de subida está en el servidor y el APK requiere una API con esta corrección y las migraciones de la entrega.

### Migraciones y configuración

| Archivo | Estado en `xlrlagqgacbwipivqxva` |
| --- | --- |
| `202612010001_coffee_mvp.sql` | Aplicada y registrada |
| `202612030001_observation_evidence.sql` | Aplicada y registrada |
| `202612030002_field_agenda.sql` | Aplicada y registrada |
| `202612030003_learning_rewards.sql` | Aplicada y registrada |

Se verificaron las tablas, funciones y disparadores relevantes, RLS en seis tablas nuevas y el historial de las cuatro migraciones. La reconciliación registró los SQL ya ejecutados. La corrección de fotos usa la política existente y funciona con la sesión ordinaria del agricultor. `OPENAI_API_KEY` y `OPENAI_MODEL` están configuradas y verificadas en `apps/api/.env`. `SUPABASE_SERVICE_ROLE_KEY` permanece en el backend para operaciones internas autorizadas. No hacen falta variables ni migraciones adicionales para esta actualización del proyecto alojado.

Los casos sin una regla aplicable conservan la solicitud de revisión del reporte. La remisión automática corresponde a las reglas aprobadas que declaran revisión individual o requieren aclarar una fertilización incompleta. La configuración de Android controla la precisión del aviso. Sin permiso de alarmas exactas se solicita una entrega aproximada.

### Decisiones y accesos pendientes

- **Agrónomo principal.** Autorizar reglas de campo con etapa, eventos, condiciones, requisitos, pasos e ilustraciones. Esto desbloquea la agenda automática con instrucciones reales. Autorizar fórmulas, unidades, conversiones, reglas de modalidad mixta y recálculo, incluidos los casos de aplicación completa, parcial, omitida y con sustitución. Esto desbloquea dosis y recálculo. Las ramas de Lamas y las discrepancias de Amazonas conservan su trazabilidad.
- **Cliente y agrónomo.** Entregar los PDF y GeoJSON de San Martín y autorizar criterios de distancia, altitud, calidad y exclusión. Esto desbloquea recomendaciones referenciales. Definir cuándo entra en vigor una corrección del agrónomo asignado. Esto desbloquea su aplicación al plan. Confirmar repetición operativa de avisos. El ajuste local permite cambiar intervalo y máximo.
- **Cliente.** Confirmar precio y condiciones de Premium, análisis incluido, soporte, cancelación y exceso de parcelas. Esto desbloquea contratación y vigencias. Confirmar convenio, recepción, plazos, costos y derivación del laboratorio. Esto desbloquea la operación externa con QR. Entregar Excel financiero y equivalencia del quintal. Esto desbloquea rentabilidad y conversiones. Acordar tarifas, vigencia y retiro de patrocinios. Esto desbloquea su operación comercial sin afectar compatibilidad técnica.
- **Capacitación.** Administración debe registrar docentes, universidad, videos, tasas de puntos y niveles reales para publicar clases de la universidad. Un canje con descuento requeriría una decisión aparte.
- **Aceptación agronómica de la IA.** Entregar casos consentidos con fotos claras, borrosas y de situaciones que requieren revisión. Esto permite evaluar la calidad de las preguntas y el uso del antecedente con fotos reales. Para entrenamiento específico se requieren además datos anonimizados y conjuntos separados de evaluación.
- **Ilustraciones.** La ficha admite una WebP aprobada y vinculada a la versión, como se documenta en el cierre posterior. El equipo agronómico debe entregar y aprobar el material para las reglas reales.

## MVP de café del 1 de diciembre de 2026

| Entorno | Evidencia de esta ronda |
| --- | --- |
| Pruebas locales Windows | NestJS y PostgreSQL embebido (PGlite). Se comprobó el rechazo de la segunda parcela gratuita y de la sexta Premium, el quinto cupo válido y una reactivación rechazada. El disparador serializa por cuenta; no se realizó una carga concurrente en PostgreSQL alojado. |
| Pruebas locales de permisos | UUID de muestra reutilizado, asignación y resultado asociado, lectura del dueño y exclusión de otro agricultor y del profesional no asignado. Transición de PDF propio de extraído a validado, con el original vinculado y campos cotejados separados. Propuesta del agrónomo, aprobación exclusiva del principal y cálculo aún pendiente. PGlite representa los objetos de Storage mediante metadatos. |
| Pruebas locales de archivos y catálogo | El extractor real de API con Poppler y Tesseract obtuvo texto del PDF anonimizado y del escaneo privado de Amazonas. En el escaneo, el extractor no promovió la tabla a campos automáticos. Se verificaron los valores contra la imagen. Un lote territorial sintético confirmó el emparejamiento WGS84, la huella del PDF y el rechazo de un duplicado. Se comprobó que el catálogo preserva la composición de dos productos iguales y oculta marca al producto sin patrocinio. El motor de dosis sigue inactivo. |
| Código y clientes | Se conserva la UI Flutter validada anteriormente. La revisión nueva incluye pruebas de TypeScript, Flutter, y pruebas de sincronización e idempotencia aisladas. |
| Supabase alojado | En la revisión del 1 de diciembre figuraban `202611100001`, `202611100002`, `202611100003`, `202611100004` y `202611270001`. Después se aplicó y verificó `202612010001_coffee_mvp.sql`, como se documenta en la ronda de campo. Sigue pendiente la aceptación integral de las nuevas rutas del MVP con Auth y Storage reales. |
| Android físico | ADB no detectó un teléfono para esta ronda. Las verificaciones físicas de noviembre descritas abajo pertenecen a la versión anterior. |

[Fuentes, celdas, estado funcional y preguntas al cliente](MVP_CAFE_20261201.md).

## Cierre de la ronda en el Redmi 14C

**Ronda cerrada.** El agricultor leyó la respuesta publicada por el agrónomo desde el panel web, tomó y volvió a abrir una foto guardada, guardó y volvió a consultar una ubicación sintética, y registró una actividad con Wi-Fi y datos móviles apagados. Tras restaurar la conexión, tocó **Intentar sincronizar**. La actividad apareció en el historial del Redmi y quedó en Supabase como una sola fila con un UUID. Esta prueba verifica la sincronización manual con ese botón.

- **Código conservado.** El repositorio tiene como commit base `b3365d23fbadb9f4ad25c046b7d4d27450fe59a4`. El trabajo validado incluía cambios locales fuera de ese commit. La copia del código actual y su documentación se conserva en `.local/demo-20261127/AgroCIC-fuentes.zip`, sin archivos locales de configuración ni credenciales. El commit base por sí solo no identifica el código del APK y no se registró un commit de compilación exacto.
- **APK probado.** `io.agrocic.app`, versión Flutter `1.0.0+1`, release ARM64 firmado con el certificado de desarrollo. Se conserva en `.local/demo-20261127/AgroCIC-1.0.0-1-arm64-qa.apk`. Su SHA-256 es `3CD2B243702896290EC14B24BB8EBEC0571BDF3ADB430BBF4123A4DFBFC0426C`, igual al APK instalado que se comprobó en el Redmi y a la salida de compilación.
- **Límite de red.** El APK consulta `http://127.0.0.1:4001/v1` en Android. El túnel `adb reverse tcp:4001 tcp:4002` lo conecta a la API de Windows. La validación usó ADB inalámbrico y Supabase alojado. El APK QA necesita la laptop y el túnel.
- **Pendientes fuera de esta ronda.** Las siete decisiones siguen abiertas, el cálculo queda en `pending_configuration` y el rediseño del logo se mantiene pendiente. Queda por desplegar y validar la conexión HTTPS y una compilación firmada para distribución. [Guía de demostración](DEMO.md)

## Informe original del 10 de noviembre de 2026

Las comprobaciones de esta primera entrega se hicieron sobre el código local, sin certificar un despliegue de producción o una conexión al Supabase del propietario. Las rondas posteriores se documentan al final.

## Entorno utilizado

| Componente | Versión utilizada |
| --- | --- |
| Node.js | 24.22.1; el proyecto requiere Node >=22.18 |
| npm | 11.9.0 |
| Next.js | 16.4.6 |
| React | 19.3.1 |
| NestJS | 11.2.9 |
| Flutter | 3.47.9 estable |
| Dart | 3.13.7 |
| sharp / libvips | 0.35.5 / 8.18.7 |

`package-lock.json` y `apps/mobile/pubspec.lock` fijan las dependencias resueltas. El SDK Flutter se instaló desde el archivo oficial estable y se verificó su SHA-256 antes de utilizarlo. El SDK no forma parte del paquete fuente.

## Resultados comprobados

| Verificación | Resultado | Qué cubre |
| --- | --- | --- |
| Configuración compartida | 2/2 pruebas correctas | Rechazo de claves secretas en clientes y de URLs no válidas. |
| Web | 7/7 pruebas correctas | Cambio de cuenta, aborto de peticiones, respuesta tardía, formularios antiguos y recuperación de contraseña ligados a la sesión original. |
| API y base de datos | 27/27 pruebas correctas | Autorización HTTP, políticas SQL, propiedad de registros, asignaciones, invariantes, idempotencia, archivos y exportación. |
| Flutter | 11/11 pruebas correctas | Configuración ausente, cola local, aislamiento por cuenta, respuestas tardías, fallo de almacenamiento y diseño en diferentes anchos. |
| TypeScript | Correcto | Comprobación de tipos de web y API. |
| Build Next.js | Correcto | Compilación de producción de la landing, acceso, espacio del agricultor y panel profesional. |
| Build NestJS | Correcto | Compilación del servidor a JavaScript. |
| Análisis Flutter | Sin incidencias | `flutter analyze --no-pub`. |
| Build Flutter web release | Correcto | Compilación del cliente Flutter; no equivale a una compilación nativa de Android/iOS. |
| Recursos WebP | Correcto | Los 12 recursos y sus copias en web y móvil coinciden por SHA-256. |
| Dependencias npm de producción | 0 vulnerabilidades reportadas | Resultado de `npm audit --omit=dev` en la fecha de la entrega; no sustituye una auditoría completa de seguridad. |

Total: **47 pruebas automatizadas correctas**, distribuidas entre configuración, web, API y Flutter.

### Base de datos y archivos

Las pruebas SQL ejecutan las migraciones del proyecto en PostgreSQL embebido mediante PGlite. Proporcionan los esquemas y funciones mínimos de `auth` y `storage` que normalmente crea Supabase. Comprueban las políticas de filas y las funciones transaccionales del proyecto. Las pruebas HTTP utilizan autenticación controlada para comprobar guardas, validación y respuestas.

Se probó además una conversión real con sharp: JPEG con orientación EXIF a WebP, orientación corregida, dimensiones máximas de 1920 px y metadatos retirados. Las pruebas verifican la selección del bucket privado, la duración de la URL firmada y la limpieza del objeto si falla la inserción de metadatos. El transporte real hacia Supabase Storage sigue pendiente de comprobar con un proyecto configurado.

### Interfaz

La landing se revisó en navegador: carga de imágenes, selector de cultivo de la vista de ejemplo, carrusel, preguntas frecuentes y ausencia de desbordamiento horizontal en el ancho de escritorio revisado. Las pruebas de widgets de Flutter comprobaron el inicio en anchos de 320, 390 y 600 px sin desbordamientos.

Las comprobaciones de widgets no equivalen a una prueba integral en un teléfono ni a una evaluación de accesibilidad con usuarios reales.

## Comandos para repetir las comprobaciones

Desde la raíz del proyecto, después de `npm ci`:

```bash
npm test
npm run typecheck
npm run build
npm run check:assets
npm audit --omit=dev
```

La prueba de API compila el servidor antes de importar sus módulos; no depende de una carpeta `dist` incluida en la entrega.

Desde `apps/mobile`, después de `flutter pub get`:

```bash
flutter analyze --no-pub
flutter test --no-pub
flutter build web --no-pub --no-web-resources-cdn --no-wasm-dry-run
```

En un entorno CI se utilizaron `CI=true`, `FLUTTER_SUPPRESS_ANALYTICS=true` y `DART_SUPPRESS_ANALYTICS=true`. Las pruebas y compilaciones no requieren una clave real de Supabase. Para ejecutar el producto autenticado sí debes pasar la configuración indicada en el README.

## Comprobaciones pendientes del entorno del propietario

No se dispuso de credenciales de Supabase, Android SDK, Xcode, dispositivos físicos ni Docker. Por ello no se afirma haber verificado:

- Auth real, confirmación de correo, SMTP, recuperación y renovación de sesión contra tu proyecto.
- Subida/lectura de archivos y aplicación de políticas en tu instalación alojada de Supabase.
- Cámara, galería, GPS, enlace de retorno y permisos en un dispositivo Android/iOS.
- Compilaciones nativas APK/AAB/IPA, firma de distribución o publicación en tiendas.
- Construcción y ejecución de los Dockerfiles.
- Un despliegue público, carga concurrente de producción o una auditoría de seguridad independiente.

Los proyectos de plataforma, permisos, redirecciones y archivos de Docker están incluidos. La compilación web de Flutter se ejecutó con el mismo código Dart que usa la app móvil.

## Aceptación funcional con tu Supabase

Después de instalar las migraciones, configurar Auth y ejecutar los tres componentes:

1. Ejecuta `npm run check:config -- --online` y consulta `/v1/health/ready`. Deben confirmar que la API puede leer el catálogo del proyecto.
2. Registra dos agricultores distintos, confirma sus correos y comprueba el acceso y la recuperación de contraseña. Cada uno debe ver únicamente sus propios cultivos.
3. Crea una parcela de café por cada cuenta gratuita. Verifica que la segunda alta se rechace y que tareas, reportes, archivos y planes queden en su parcela. Usa registros heredados en una base aislada para probar el selector con más de una parcela.
4. Crea una observación con una fotografía del dispositivo. Abre su vista de detalle y comprueba que el archivo se sirve mediante una URL firmada y que otra cuenta no puede abrirlo sin permiso.
5. Crea el primer administrador con el procedimiento del README. Asigna un agrónomo a uno de los cultivos y solicita una revisión. El profesional debe ver sólo los cultivos que puede atender; su respuesta debe llegar al historial y a las notificaciones internas.
6. Crea una tarea y registra una ejecución parcial. Después registra la ejecución completa. Confirma la separación entre registro de labor, guía de preparación y estado de tarea.
7. Sube un análisis, comprueba la preservación del original y registra una propuesta de corrección. Guarda una solicitud de cálculo y comprueba el estado pendiente, el historial y los resultados vacíos. Envía un mensaje como agrónomo y comprueba su lectura desde Flutter y web.
8. Con una sesión abierta, interrumpe la conexión y registra una observación o labor. Vuelve a conectar y sincroniza. Reintentar el mismo UUID no debe duplicar el evento. Un error real de almacenamiento debe mostrarse sin afirmar un guardado local.
9. Cambia de cuenta mientras haya una consulta pendiente. No deben aparecer datos, formularios ni fotos de la cuenta anterior. Al cerrar sesión con pendientes locales se debe advertir de su eliminación.
10. Completa una lección, exporta el historial CSV y comprueba las preferencias del perfil. Si configuraste la clave administrativa sólo en el servidor, prueba la eliminación de una cuenta de prueba.

## Alcance funcional explícito

La orientación actual usa reglas descriptivas y revisión profesional. No hay un proveedor de IA generativa conectado, diagnóstico automático confirmado, ajuste automático de dosis por clima ni envío push externo. Las notificaciones son internas; la sincronización pendiente se ejecuta con la app abierta o al volver a primer plano. Estas condiciones también se explican en el README y en los flujos de interfaz.

## Verificación del flujo de café

- Pasaron 6 pruebas de scripts, 10 de web y 45 de API, incluidas las pruebas PostgreSQL aisladas de migraciones, roles, archivos, conversaciones, versiones y montos.
- Pasaron 30 pruebas de Flutter. Se incluyeron las pantallas de análisis, abonamiento, soporte, progreso y biblioteca a 320, 390 y 600 px con texto ampliado.
- Pasaron la comprobación de tipos y la compilación de producción de NestJS y Next.js. El análisis de Dart terminó sin incidencias y la compilación web de Flutter generó `build/web`.
- El proceso local de NestJS respondió en `/v1/health`. La conexión saliente a Supabase devolvió `EACCES` en este entorno, por lo que preparación y catálogo respondieron HTTP 503. Las migraciones se probaron en una base aislada.
- La prueba del PDF dañado verificó un estado sin texto ni parámetros inventados. La extracción positiva quedó pendiente de verificación con Poppler y Tesseract en el entorno de ejecución.
- La prueba en un teléfono físico y la validación integral contra un proyecto Supabase desplegado quedan pendientes.

### Revalidación en Windows del 27 de noviembre de 2026

- Pasaron 61 pruebas de scripts, web y API, incluidas las migraciones en PGlite. También pasaron la comprobación de tipos y las compilaciones de NestJS y Next.js.
- Pasaron 30 pruebas de Flutter, el análisis estático y la compilación web. La prueba de reintento verifica que la cola conserva el UUID tras un fallo de conexión y sólo comunica un envío cuando la API lo confirma. La agenda y el historial de labores se recargan después de un envío confirmado.
- La API local, ejecutada con acceso a red, devolvió HTTP 200 en `/v1/health`, `/v1/health/ready` y `/v1/catalog/crop-types`. Se consultaron rutas de lectura. La última migración se verificó en la base aislada.
- Los 12 recursos WebP coincidieron por SHA-256. Poppler y Tesseract quedaron pendientes de instalación en el PATH de Windows para probar la extracción positiva.

### Cierre de verificaciones en Windows y Supabase alojado

| Comprobación | Resultado |
| --- | --- |
| Migración incremental `202611270001_coffee_workflow.sql` | El dry-run informó que el proyecto no está vinculado. El intento de vinculación devolvió `AccessTokenRequiredError`. No se aplicaron migraciones en esta sesión y el bootstrap no se ejecutó. En el proyecto alojado, el RPC de cálculo devolvió `PGRST202` y las rutas administrativas nuevas devolvieron HTTP 503. La migración, sus funciones y políticas se verificaron en PostgreSQL aislado. |
| Autenticación y permisos reales | Supabase Auth aceptó las cuentas de administrador y agrónomo. Los dos perfiles se consultaron con NestJS y ambas sesiones renderizaron `/panel` en Edge mediante Chrome DevTools Protocol. El administrador pudo consultar usuarios y asignaciones. El agrónomo consultó su espacio y recibió HTTP 403 en la ruta de usuarios administrativos. La cuenta de agricultor devolvió `invalid_credentials`. Engram y la integración de Chrome DevTools no aparecieron en el catálogo disponible. |
| Extracción local | Poppler 26.09.0 y Tesseract 5.4.0 con `spa` quedaron en el entorno de Windows. El verificador encontró los tres binarios requeridos. La función compilada que consume NestJS extrajo texto y los valores originales de ambas muestras sintéticas, `qa-suelo-texto.pdf` mediante Poppler y `qa-suelo-escaneo.png` mediante OCR. Las muestras están en `.local/validation-soil/`. |
| Almacenamiento privado y revisión | La verificación alojada de subida, conservación del original y persistencia de la extracción quedó pendiente. Requiere la migración, una sesión válida de agricultor y `SUPABASE_SERVICE_ROLE_KEY` en la API para guardar el texto. |
| Android físico | ADB detectó un dispositivo Android 14. El APK release ARM64 firmado quedó instalado y se verificó por SHA-256 que coincide con la compilación. `MainActivity` arrancó en primer plano. El APK de prueba apunta a la API local por USB. La conexión ADB fue intermitente y no se obtuvo una respuesta HTTP desde el teléfono, aunque la API respondió HTTP 200 desde Windows. El acceso de agricultor, cámara o galería, ubicación y recorridos autenticados siguen pendientes. |
| Plan sin fórmula y sincronización | La base aislada confirmó que la solicitud queda en `pending_configuration` sin resultado y que reintentar una aplicación con el mismo UUID no duplica el registro. La ejecución con un agricultor autenticado, la prueba sin conexión en el teléfono y la lectura de contenido descargado quedan pendientes. |

Los datos de las muestras de OCR son sintéticos y permanecen fuera del proyecto Supabase alojado. Las decisiones agronómicas y comerciales siguen pendientes en [DECISIONES_CLIENTE.md](DECISIONES_CLIENTE.md).

Se repitieron las 61 pruebas de scripts, web y API y el chequeo de tipos web. Para retomar el despliegue incremental, vincula el proyecto con una sesión de gestión de Supabase y revisa la salida de `supabase db push --remote --dry-run` antes de aplicar los cambios.

## Seguimiento del despliegue y del recorrido móvil

| Estado | Evidencia |
| --- | --- |
| Comprobado en pruebas aisladas | `npm.cmd test`: **61 pruebas**, 6 de scripts (configuración, iconos y política HTTP del APK), 10 de web (errores de autenticación y aislamiento de sesiones) y 45 de API (HTTP, extracción, archivos y PostgreSQL/PGlite). La revisión añade al caso SQL de suelo una escritura privilegiada, lectura como propietario y rechazo de lectura y escritura por usuarios sin permiso. PGlite simula metadatos y políticas de Storage. No prueba los bytes en Storage alojado. |
| Comprobado en pruebas aisladas | `flutter.bat test --no-pub --reporter expanded`: **30 pruebas**, fuera de las 61. Se ejecutó toda la carpeta `apps/mobile/test`: `api_errors`, `auth_layout`, `configuration`, `home_layout`, `offline_queue`, `parcel_location`, `session_isolation`, `theme` y `workspace_layout`. Esta revisión repitió las pruebas de Flutter. El análisis y el build web anotados arriba corresponden a la revisión anterior. |
| Comprobado en pruebas aisladas | Se ejecutó `setup.mjs` en un directorio temporal con una clave ficticia. Conservó la clave del backend al regenerar la configuración para el mismo proyecto, no la trasladó a Next.js ni Flutter y no la reutilizó al cambiar de proyecto. |
| Comprobado contra Supabase alojado | API, web y configuración Flutter apuntan a `xlrlagqgacbwipivqxva`. El catálogo respondió HTTP 200 mediante la API REST de Supabase. El `PGRST202` del RPC y el `invalid_credentials` del agricultor corresponden a la comprobación alojada anterior. |
| Comprobado en Android físico | La revisión anterior documentó la instalación y el arranque de `MainActivity`. En esta revisión ADB detectó el modelo `23117RA68G`, pero `pm path io.agrocic.app` no devolvió una ruta y `adb reverse --list` no mostró un túnel. Esta consulta no confirma el APK instalado en el Redmi de la revisión anterior. |
| Bloqueado por acceso o configuración | La CLI 3.4.0 devolvió `ProjectRefNotLinkedError` al consultar el historial y `AccessTokenRequiredError` al intentar vincular. No se aplicaron migraciones ni se ejecutaron reset o bootstrap. Pendientes la verificación del RPC alojado, la cuenta del agricultor en Authentication, la prueba de persistencia de Storage y el recorrido autenticado de Android y web. |
| Pendiente por una decisión del cliente | Las siete decisiones permanecen abiertas en [DECISIONES_CLIENTE.md](DECISIONES_CLIENTE.md). |

### Migración incremental, historial y PostgREST

La migración revisada es [202611270001_coffee_workflow.sql](../supabase/migrations/202611270001_coffee_workflow.sql). Agrega tablas, políticas, funciones y triggers, inicializa las modalidades, ajusta la visibilidad del catálogo y crea versiones iniciales de planes existentes. Conserva las filas previas. En instalaciones anteriores cambia los permisos de revisión y alta de parcelas. En una base aislada se verificaron los datos legados, las políticas y el cálculo pendiente sin resultados.

Una vez vinculada la CLI, compara `migration list --remote` y `db push --remote --dry-run`. Si hay versiones antiguas que el historial no refleja, comprueba sus efectos en el esquema antes de avanzar. Si existe divergencia, evita repetir la migración inicial sobre una base existente.

Si se usa SQL Editor, consulta primero el historial y el esquema. Si las migraciones anteriores están materializadas y la de café aún no se ejecutó, usa el contenido completo del archivo incremental indicado dentro de una transacción. Tras confirmar sus efectos, registra la versión con `migration repair 202611270001 --status applied --remote` y vuelve a comprobar el historial y el dry-run. Este comando solo registra la versión.

Consulta de verificación para SQL Editor:

```sql
select to_regclass('supabase_migrations.schema_migrations') as migration_ledger;

select n.nspname as schema_name, p.proname,
       pg_get_function_arguments(p.oid) as arguments,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') as can_execute
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in ('request_agronomic_calculation', 'link_soil_analysis');

select relname, relrowsecurity
from pg_class
where oid in (to_regclass('public.soil_analyses'), to_regclass('public.agronomic_calculations'));

select id, public from storage.buckets where id = 'agrocic-soil';
```

Cuando exista la tabla de historial, consulta `select version from supabase_migrations.schema_migrations order by version;`. La llamada de NestJS exige `public.request_agronomic_calculation(p_crop_id uuid, p_analysis_id uuid DEFAULT NULL, p_parent_id uuid DEFAULT NULL)` con ejecución para `authenticated`. Si esa firma y sus permisos coinciden y persiste `PGRST202`, ejecuta `notify pgrst, 'reload schema';` y vuelve a probar el RPC con una sesión de agricultor. Los 503 de consultas pasadas por `unwrap` conservan la causa original y la registran del lado del servidor.

### Extracción y conexión Android

El original se guarda con la sesión del agricultor en `agrocic-soil`. `public.link_soil_analysis` comprueba propietario de la parcela, prefijo del objeto y existencia en Storage. `CoffeeController.uploadAnalysis` usa acceso privilegiado solo para escribir el resultado calculado por el servidor en `public.soil_analyses`, condicionado al ID, propietario, parcela y ruta del original. Sin clave, el original se conserva y el análisis queda en `pending` con un aviso de servidor. Una escritura SQL como usuario autenticado devuelve `42501` en la prueba aislada. El valor local del backend no se pudo validar como clave privilegiada. La configuración operativa, si se necesita, va en `apps/api/.env`. El original y el texto siguen pendientes de verificación en el proyecto alojado con dos sesiones.

El APK release ARM64 en disco contiene `http://127.0.0.1:4001/v1` y el host esperado de Supabase. La política generada para ese release permite HTTP específicamente para `127.0.0.1`. Windows escuchó en `0.0.0.0:4001` y el endpoint local de salud respondió HTTP 200. Con esa compilación, `127.0.0.1` apunta al teléfono y requiere un túnel `adb reverse tcp:4001 tcp:4001`. Para conectarse por LAN hay que generar otro APK con la URL LAN y su excepción HTTP específica, o usar una URL HTTPS accesible. Queda pendiente recibir HTTP 200 en el teléfono y completar acceso, parcela, aplicación, historial, análisis, respuesta del agrónomo en web, cámara, ubicación y sincronización única sin conexión.

### Continuación después de autorizar la CLI

| Estado | Evidencia |
| --- | --- |
| Comprobado contra Supabase alojado | El historial estaba vacío. La inspección SQL confirmó las 16 tablas base con RLS, los catálogos, el bucket base, el RPC de perfil y que todas las cuentas Auth tenían perfil. La política anterior de cultivos aún no incluía la comprobación directa de propietario. Se registraron como aplicadas las versiones `202611100001` a `202611100003`, sin ejecutarlas de nuevo. El segundo dry-run mostró solo `202611100004` y `202611270001`. Ambas se aplicaron y el historial final alineó las cinco versiones. No se ejecutó reset ni bootstrap. Antes y después del despliegue hubo tres perfiles y cero parcelas, aplicaciones y planes, antes de crear los registros QA. |
| Comprobado contra Supabase alojado | El catálogo de PostgreSQL confirmó `public.request_agronomic_calculation(p_crop_id uuid, p_analysis_id uuid DEFAULT NULL, p_parent_id uuid DEFAULT NULL)`, con permiso de ejecución para `authenticated`. A través de NestJS el POST respondió 201 con `pending_configuration` y `result: null`. Una llamada directa a PostgREST con los tres parámetros y una parcela no autorizada devolvió `42501`, confirmando que la función se resolvió. No hizo falta recargar manualmente la caché. |
| Comprobado contra Supabase alojado | La nueva cuenta inició sesión y NestJS verificó el rol `farmer`. Se creó la parcela **QA AgroCIC - Parcela de prueba** y una aplicación simulada. Enviar dos veces el mismo UUID dejó un solo registro en el historial. La ruta de conversación respondió 200 y la de usuarios administrativos devolvió 403 al agricultor. |
| Comprobado contra Supabase alojado | Se subió un PDF sintético y se volvió a consultar el análisis. El propietario descargó el original mediante URL firmada y el SHA-256 coincidió con el archivo enviado. La ruta de firma devolvió 401 sin sesión y el bucket denegó la descarga directa anónima. El bucket es privado y `soil_analyses` tiene RLS activo. La separación entre dos cuentas autenticadas se comprobó en PGlite y queda por comprobar contra el proyecto alojado. |
| Bloqueado por acceso o configuración | El análisis alojado quedó en `pending` y sin texto. La instancia registró `SUPABASE_SERVICE_ROLE_KEY missing`. Para completar la prueba, guarda la clave válida del proyecto en `apps/api/.env` y reinicia la API con Poppler y Tesseract en su PATH. Falta repetir la subida y lectura con una muestra sintética nueva. |
| Comprobado en Android físico | El Redmi 14C, modelo `2409BRN2CL`, tenía instalado `io.agrocic.app`. El SHA-256 del APK instalado coincide con el release ARM64 local que contiene `http://127.0.0.1:4001/v1`. La primera instancia en Windows, puerto 4001, respondió salud pero devolvió 503 al comprobar sesiones. Se inició una instancia de validación con red en Windows, puerto 4002, y se configuró `adb reverse tcp:4001 tcp:4002`. Desde el propio Redmi, `GET /v1/health/ready` devolvió HTTP 200 y la app cargó el inicio tras reintentar. |
| Comprobado en Android físico | Se inició sesión con la cuenta de agricultor nueva y se abrió la parcela de prueba creada mediante la API. Se interrumpió solo el túnel de la API. Una aplicación de fertilización de prueba mostró «Guardado en este dispositivo» y «Pendiente de sincronización». Tras restaurar el túnel y tocar «Intentar sincronizar», apareció en Historia de tus labores. Supabase confirmó una fila y un UUID para ese registro. La prueba verificó pérdida y recuperación de acceso a la API con la app abierta. |
| Comprobado en Android físico y Supabase alojado | Desde el selector de archivos del Redmi se subió el PNG sintético como **QA Redmi PNG**. La API volvió a consultar el análisis, obtuvo una URL firmada y descargó un original cuyo SHA-256 coincidió con la muestra. La extracción permaneció en `pending`. |
| Comprobado en Android físico | «Reportar con foto» abrió la cámara nativa del Redmi. Se comprobó el lanzamiento de la captura, sin tomar ni subir una foto de cámara. El asistente de parcelas solicitó permiso de ubicación, recibió una posición en vivo con precisión indicada de ±40 m y permitió detener la lectura. Se cerró el asistente sin guardar la ubicación ni crear otra parcela. |
| Bloqueado por acceso o configuración | El panel de validación local respondió HTTP 200 en `http://127.0.0.1:3003/panel`, con API en el puerto 4003. La parcela QA seguía sin asignación ni respuesta de agrónomo al consultar Supabase. Pendientes el acceso al panel como administrador y agrónomo, la asignación, el envío y la lectura de la respuesta desde el Redmi. |
| Pendiente por una decisión del cliente | Siguen pendientes las siete decisiones de [DECISIONES_CLIENTE.md](DECISIONES_CLIENTE.md). El cálculo conserva `pending_configuration` y no genera resultados. |

Las 61 pruebas de npm y las 30 pruebas de Flutter del apartado anterior son resultados de la revisión automatizada anterior. En esta continuación se realizaron las comprobaciones alojadas y físicas indicadas en la tabla.

La simulación final de la CLI confirmó `upToDate: true` con cero migraciones pendientes. La pantalla de análisis del Redmi mostró tanto **QA Redmi PNG** como el PDF sintético.

### Revalidación después de configurar la clave del backend

| Estado | Evidencia |
| --- | --- |
| Comprobado contra Supabase alojado | Se reiniciaron las instancias de validación de la API en los puertos 4002 y 4003. Ambas respondieron HTTP 200 en `/v1/health/ready`. Supabase aceptó la clave en una consulta privilegiada. Para el OCR se configuró el modelo oficial `spa` de Tesseract en `.local/tessdata`, solo para esos procesos. |
| Comprobado contra Supabase alojado | Una muestra PNG sintética nueva, **QA OCR posreinicio**, respondió HTTP 201 con `extracted`. El agricultor volvió a consultar el texto, confirmó un parámetro extraído de 125 mg/kg de potasio y descargó el original mediante URL firmada. El SHA-256 del original coincidió con el archivo enviado. |
| Comprobado contra Supabase alojado | Un segundo agricultor autenticado, sin asignación, obtuvo una lista vacía para el texto, no pudo descargar el objeto directo de Storage y recibió HTTP 404 al solicitar la URL firmada. Se eliminó únicamente la cuenta temporal creada para esa comprobación. |
| Bloqueado por acceso | Faltan las sesiones web de administrador y agrónomo para asignar la parcela QA, enviar la respuesta y comprobar su lectura en el Redmi. |
| Bloqueado por disponibilidad del dispositivo | Se restableció el túnel ADB, pero la consulta posterior lo encontró vacío y el Redmi estaba en uso en otra aplicación. Quedan pendientes la captura y persistencia de una foto de cámara, el guardado de un punto de prueba y el ensayo con radios desconectadas. Se mantienen las comprobaciones anteriores de cámara abierta, ubicación en vivo y sincronización única al interrumpir y recuperar solo la API. |

Las siete decisiones del cliente permanecen pendientes y el cálculo sigue en `pending_configuration`.

### Preparación de los recorridos restantes

| Recorrido | Resultado |
| --- | --- |
| Administrador y agrónomo | Se confirmaron las dos cuentas y sus roles en el proyecto alojado. Se abrieron dos perfiles aislados de Edge con el ingreso de AgroCIC en `http://127.0.0.1:3003/auth/ingresar?next=%2Fpanel`, identificados por rol. Ambas ventanas seguían en el formulario de ingreso en la última comprobación. La asignación, la respuesta y su lectura desde Android quedan pendientes del acceso local. |
| Redmi físico | Las API de validación de los puertos 4002 y 4003 respondieron HTTP 200 en `/v1/health/ready`. ADB no detectó ningún teléfono. Pendientes captura, guardado y consulta de fotografía, guardado y consulta de una ubicación de prueba, y sincronización con Wi-Fi y datos móviles apagados y el túnel retirado. Las comprobaciones físicas anteriores conservan su alcance. |

### Asignación y respuesta verificadas en la web

- Desde el panel web, el administrador asignó **QA AgroCIC - Parcela de prueba** al agrónomo. Al actualizar su panel, el agrónomo pudo seleccionar la parcela y publicar una respuesta QA en **Soporte**. La interfaz mostró el mensaje como **Enviado**.
- Con la sesión autenticada del agricultor, `GET /v1/crops/:id/case/messages` respondió HTTP 200 y devolvió exactamente una respuesta QA con rol de autor `agronomist`. ADB seguía sin detectar el Redmi. Quedan pendientes la lectura en el teléfono y las otras pruebas físicas del apartado anterior.

### Nuevo intento con el Redmi conectado por USB

- La API de validación respondió HTTP 200 en `/v1/health/ready`. ADB mantuvo el servidor activo, pero `adb devices` devolvió una lista vacía y el túnel no se pudo establecer. No apareció un dispositivo en estado `unauthorized`.
- Windows mostró primero el dispositivo compuesto Xiaomi como desconectado y luego el Redmi 14C conectado como dispositivo portátil MTP (`wpdmtp.inf`, estado Iniciado). En esa última enumeración no apareció una interfaz ADB del Redmi. El registro del mismo servidor ADB contenía fallos de lectura del transporte USB del Redmi.
- Quedan pendientes la lectura de la respuesta en la app, el guardado y la consulta de una foto y una ubicación, y la prueba con Wi-Fi y datos móviles apagados y el túnel retirado. La comprobación anterior de cola y sincronización única al cortar solo la API se conserva. No se cambiaron radios, permisos o controladores durante este intento.

### Reanudación de las pruebas físicas tras comparar los dos Xiaomi

- **Respuesta del agrónomo comprobada en el Redmi 14C.** Tras restablecer el túnel al puerto 4002 de Windows, la sesión de agricultor abrió «Soporte de la parcela» y mostró la respuesta QA con el autor «Agrónomo».
- **Captura comprobada, persistencia pendiente.** La app abrió la cámara trasera, tomó la fotografía y devolvió la captura al borrador. El guardado y la apertura posterior quedaron pendientes al perderse repetidamente el transporte USB mientras el reporte seguía abierto.
- **Ubicación guardada y prueba con radios apagadas pendientes.** Windows llegó a mostrar las interfaces ADB y MTP iniciadas mientras `adb devices` estaba vacío. El registro del mismo servidor ADB mostró nuevos `read failed` del Redmi. No se inició el ensayo que apaga Wi-Fi y datos móviles con ese enlace inestable. Se conservan los resultados previos de ubicación en vivo y sincronización única al interrumpir solo el acceso a la API.

### Continuación por ADB inalámbrico

- **Foto comprobada en el Redmi y Supabase alojado.** Se capturó una foto desde AgroCIC, se confirmó un adjunto en la revisión, se guardó el reporte y se volvió a abrir «Tu observación» en el teléfono. Con la sesión del agricultor se obtuvo una URL firmada y se descargó la imagen WebP (1355 × 1800) con HTTP 200.
- **Ubicación comprobada en el Redmi y Supabase alojado.** Se guardó una localidad y un par de coordenadas sintéticas desde la ficha de la parcela QA. Al reabrirla, la app mostró los campos guardados. Una consulta alojada corroboró que el nombre de localidad y ambos valores coincidían. No se guardó la ubicación real del teléfono.
- **Sin conexión con radios apagadas, pendiente de verificación.** Se preparó una labor QA y se retiró el túnel. Se inició un proceso local en Android con restauración automática prevista de ambos radios, inicialmente encendidos. El transporte inalámbrico quedó `offline` y el puerto anterior rechazó conexiones. No se pudo recuperar el registro del teléfono para constatar el estado de ambos radios y de la cola. Supabase aún mostraba cero filas para la labor nueva. Falta recuperar ADB, verificar el guardado local y comprobar una única fila al sincronizar.

### Cierre de la prueba física sin internet

- Al reconectar ADB al nuevo puerto inalámbrico, el registro del Redmi confirmó Wi-Fi y datos móviles apagados (`wifi=0 data=0`), el túnel retirado, la conexión a la API rechazada y el guardado en cola. La app aún mostraba «Guardado en este dispositivo» y «Pendiente de sincronización». Antes de restaurar el túnel, Supabase tenía cero filas para **QA Redmi Radios Apagadas**.
- Se comprobó que Wi-Fi y datos móviles volvieron al estado original encendido. Tras restablecer el túnel y tocar «Intentar sincronizar», el Redmi mostró **QA Redmi Radios Apagadas** como completada en «Historia de tus labores». Supabase devolvió una fila y un UUID para esa actividad.
- Quedaron completados los recorridos pendientes de lectura de la respuesta del agrónomo, captura y consulta de foto, guardado y consulta de ubicación sintética y sincronización sin duplicar. Los cortes intermitentes de ADB por USB siguen siendo un problema aparte. Las siete decisiones permanecen abiertas y la comprobación alojada confirmó que el cálculo sigue en `pending_configuration`, sin resultado.

### Capacitaciones con video y planes de cuenta

- **Pruebas aisladas.** La API normaliza enlaces de YouTube y admite quitar el video sin perder el texto. Las pruebas PostgreSQL comprobaron el control de borradores, la publicación y su revocación, y el aviso de cambios. Las pruebas web y Flutter verificaron que el código HTTP 409 de límite se conserva para abrir el diálogo correspondiente. Flutter pasó el análisis estático y la prueba de distribución a partir de 320 px.
- **Supabase alojado.** La migración `202612010002_learning_youtube.sql` figura en el historial. Cursos y lecciones tienen la columna `youtube_url` y `learning_revision` está en `supabase_realtime`. Con las cuentas de prueba se guardó y volvió a consultar un enlace en un borrador y en su lección, se quitó el enlace de la lección y se recibió una actualización por Realtime. El agricultor no pudo consultar el borrador ni editarlo. La migración `202612010001_coffee_mvp.sql` sigue pendiente y el cupo Premium efectivo alojado sigue por configurar. Los planes muestran 1 parcela activa para Gratuito y hasta 5 previstas para Premium. El precio y la contratación siguen pendientes.
- **Navegador con Supabase alojado.** Edge mostró la miniatura en el editor y actualizó una tarjeta de capacitación al guardar desde otra sesión, sin recargar la página. Un intento de añadir una segunda parcela activa a una cuenta gratuita abrió el aviso centrado. «Ver más información» mostró la comparación de planes y al volver se conservó el nombre que se había escrito. La portada local mostró ambos planes en `/#planes`.
- **Android físico.** Se compiló el APK en `.local/mobile-capacitaciones-20261201/AgroCIC-capacitaciones.apk`. El último puerto de depuración Wi-Fi del Redmi rechazó nuevas conexiones y ADB no detectó un puerto alternativo. Quedan pendientes la instalación de este APK y el recorrido en vivo desde el teléfono.

### Cupos editables y paleta verde · 2 de diciembre de 2026

- **Pruebas aisladas.** Se comprobó que solo el administrador puede ajustar los cupos. Bajar el límite conserva las parcelas actuales y bloquea el alta o reactivación mientras se esté en el límite o por encima. Se probaron ambos órdenes de migración del MVP y del editor de cupos. Flutter pasó análisis estático y sus 31 pruebas, incluida la de contraste de las acciones verdes.
- **Supabase alojado y navegador.** La migración `202612010003_editable_parcel_limits.sql` quedó registrada. Edge abrió **Gestionar → Planes de cuenta**, guardó el cupo Gratuito usando su valor vigente y mostró ese valor en la portada como visitante. Un cliente anónimo recibió el evento Realtime con una escritura de prueba que conservó el mismo valor. El cupo Gratuito quedó en 1 y el de Premium sigue sin configurar. En Edge se verificaron el verde base `#009F08` y los botones `#008307`.
- **Android físico.** APK compilado en `.local/mobile-planes-verde-20261202/AgroCIC-planes-verde.apk`. Se comprobó que su binario Flutter difiere del APK anterior. La prueba física sigue pendiente porque ADB no detectó el Redmi ni anunció un servicio inalámbrico.
