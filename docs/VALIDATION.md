# Verificación de la entrega

Fecha: **10 de noviembre de 2026**. Este informe describe las comprobaciones ejecutadas sobre el código entregado; no certifica un despliegue de producción ni una conexión a un proyecto Supabase del propietario.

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
3. Crea dos parcelas de la misma especie y una de otra especie. Cambia entre ellas y comprueba que tareas, reportes, planes e historial conservan el cultivo correcto.
4. Crea una observación con una fotografía del dispositivo. Abre su vista de detalle y comprueba que el archivo se sirve mediante una URL firmada y que otra cuenta no puede abrirlo sin permiso.
5. Crea el primer administrador con el procedimiento del README. Asigna un agrónomo a uno de los cultivos y solicita una revisión. El profesional debe ver sólo los cultivos que puede atender; su respuesta debe llegar al historial y a las notificaciones internas.
6. Crea una tarea y registra una ejecución parcial. Después registra la ejecución completa. Confirma la separación entre registro de labor, guía de preparación y estado de tarea.
7. Crea un plan y solicita revisión. Comprueba que las notas del agricultor se conservan y que la respuesta profesional aparece en su campo propio.
8. Con una sesión abierta, interrumpe la conexión y registra una observación o labor. Vuelve a conectar y sincroniza. Reintentar el mismo UUID no debe duplicar el evento. Un error real de almacenamiento debe mostrarse sin afirmar un guardado local.
9. Cambia de cuenta mientras haya una consulta pendiente. No deben aparecer datos, formularios ni fotos de la cuenta anterior. Al cerrar sesión con pendientes locales se debe advertir de su eliminación.
10. Completa una lección, exporta el historial CSV y comprueba las preferencias del perfil. Si configuraste la clave administrativa sólo en el servidor, prueba la eliminación de una cuenta de prueba.

## Alcance funcional explícito

La orientación actual usa reglas descriptivas y revisión profesional. No hay un proveedor de IA generativa conectado, diagnóstico automático confirmado, ajuste automático de dosis por clima ni envío push externo. Las notificaciones son internas; la sincronización pendiente se ejecuta con la app abierta o al volver a primer plano. Estas condiciones también se explican en el README y en los flujos de interfaz.
