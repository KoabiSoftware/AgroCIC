# AgroCIC — Centro de Inteligencia del Cultivo

Aplicación para caficultores que registra parcelas, análisis de suelo, aplicaciones, gastos y producción. Los planes de abonamiento están pendientes de las fórmulas aprobadas. Consulta [las siete decisiones del cliente](docs/DECISIONES_CLIENTE.md).

Este repositorio contiene una landing en **Next.js**, un espacio web para agricultores y profesionales, una API en **NestJS** y la app del agricultor en **Flutter/Dart**. La autenticación, PostgreSQL y los archivos privados utilizan **Supabase**. No contiene Firebase ni Firestore.

## Qué incluye

| Aplicación | Funciones |
|---|---|
| Web pública | Landing de la referencia: barra flotante redondeada, hero editorial, carrusel de cultivos, funciones, agronomía, pasos, roles, FAQ y fotografía de cierre. Responsive. |
| Web autenticada | Cuenta, múltiples cultivos, observaciones, fotos, tareas, labores, planes, documentos, clima, CSV, formación y perfil. |
| Panel profesional | Revisión de reportes y planes, asignaciones, usuarios, catálogo, capacitación y **Suelo y fertilización**, con muestras, importaciones, mapa y métodos versionados. |
| Flutter | Flujo del agricultor: acceso, alta de cultivos, ubicación, inicio, observaciones, cámara/galería, seguimiento, agenda, fertilización, labores, cola local, historial, progreso, perfil y cursos. |
| Backend | Validación, autorización, RLS, archivos privados convertidos a WebP, URLs firmadas, historial transaccional, revisión profesional, exportación y clima. |

La landing conserva la paleta crema/verde/naranja. La app utiliza carbón, **verde lima `#B7F34B`** y naranja `#F07926`.

Para registrar una muestra, revisar un original o configurar un método, abre **Panel → Suelo y fertilización**. Consulta el [recorrido de uso](docs/FLOWS.md#suelo-y-fertilización), las [rutas y migraciones](docs/API.md#suelo-y-fertilización) y el [registro de validación](docs/VALIDATION.md).

## Requisitos

- Node.js **22.18 o superior** y npm. Las versiones resueltas quedan fijadas en `package-lock.json`.
- Flutter estable. Verificación de esta entrega: **Flutter 3.47.9 / Dart 3.13.7**. Las dependencias móviles quedan fijadas en `apps/mobile/pubspec.lock`.
- Para Android: Android Studio, SDK de Android, emulador o dispositivo y Java compatible con el proyecto generado.
- Para iOS: macOS, Xcode y configuración de firma propia.
- Un proyecto Supabase nuevo, o una base dedicada a AgroCIC.

## Inicio rápido

### 1. Instalar el proyecto y crear la configuración

Desde la carpeta `agrocic`:

```bash
npm ci
npm run setup
```

La primera ejecución crea `.env` a partir de `.env.example`. Edita ese archivo y completa:

```dotenv
SUPABASE_URL=https://TU_PROYECTO.supabase.co
SUPABASE_PUBLISHABLE_KEY=TU_CLAVE_PUBLICA
API_PORT=4000
WEB_URL=http://localhost:3000
API_URL=http://localhost:4000/v1
MOBILE_API_URL=http://10.0.2.2:4000/v1
AUTH_REDIRECT_URL=io.agrocic.app://login-callback/
```

Usa la clave **publishable** o la antigua **anon**, nunca una clave secreta en la web o el teléfono. El script rechaza claves `service_role` en la configuración pública. `SUPABASE_SERVICE_ROLE_KEY` es opcional y se utiliza únicamente en el backend para almacenar la extracción de análisis y eliminar cuentas con sus archivos. Los originales se pueden subir y revisar con la clave pública y una sesión válida. Para extraer texto localmente instala Poppler (`pdftotext`, `pdftoppm`) y Tesseract con el idioma español (`spa`) en el PATH de la API. Dockerfile.api incluye las herramientas. Ejecuta `npm run check:soil-tools` para comprobar los ejecutables y el idioma. En PDF escaneados se intenta OCR de la primera página.

Ejecuta de nuevo:

```bash
npm run setup
npm run check:config
```

Se generan `apps/api/.env`, `apps/web/.env.local` y `apps/mobile/config/local.json`. No se incluyen claves reales en esta entrega. No subas estos archivos a un repositorio público. Si ya creaste archivos `.env` manualmente, el script los conserva; `npm run setup -- --force` permite regenerarlos desde la configuración raíz.

### 2. Instalar la base de datos

Opción recomendada, desde la raíz:

```bash
npx supabase login
npx supabase link --project-ref TU_PROJECT_REF
npx supabase db push --remote --dry-run
npx supabase db push --remote
```

Con Supabase CLI 3, `--remote` selecciona el proyecto alojado vinculado; sin ese indicador, `db push` apunta a PostgreSQL local. Revisa primero el resultado de `--dry-run` antes de aplicar las migraciones.

Las migraciones crean las tablas, restricciones, funciones, permisos, bucket privado y catálogos iniciales. Los catálogos iniciales vienen en la segunda migración. La última migración activa café para las nuevas altas y deja la biblioteca técnica vacía hasta incorporar material revisado.

Alternativa: abre el SQL Editor de tu proyecto y ejecuta, en orden, todos los archivos de `supabase/migrations/`. También se incluye `supabase/bootstrap.sql` con todas las migraciones para instalar una base nueva, incluidas las cuentas registradas antes de crear las tablas. Utiliza **una sola** de estas rutas. El bootstrap no es un script para reiniciar datos y no debe ejecutarse repetidamente sobre una instalación existente.

### 3. Configurar Supabase Auth

En **Authentication → URL Configuration**:

- Site URL: `http://localhost:3000` durante el desarrollo.
- Redirect URLs: `http://localhost:3000/auth/callback`, `http://localhost:3000/auth/restablecer` y `io.agrocic.app://login-callback/`.
- Si pruebas Flutter en web: añade `http://localhost:8080/`.
- Al publicar, añade las direcciones HTTPS definitivas y actualiza la configuración local.

Activa correo y contraseña. La interfaz contempla confirmación de correo y recuperación de contraseña. Configura SMTP en Supabase para enviar correos a usuarios reales fuera de las limitaciones del servicio de prueba. Esta versión no requiere Google OAuth.

Si un correo móvil abre `localhost` o una cuenta ya creada no carga su perfil, consulta **[docs/AUTH_TROUBLESHOOTING.md](docs/AUTH_TROUBLESHOOTING.md)**. No hace falta registrar otra cuenta ni desactivar la confirmación del correo.

### 4. Ejecutar web y API

Los puertos de esta sección son los predeterminados para una instalación nueva. Para reproducir la ronda de validación del Redmi con el APK guardado, sigue la [guía de demostración en Windows](docs/DEMO.md). El APK probado usa el puerto 4001 en el teléfono y el túnel lo lleva al puerto 4002 de Windows.

```bash
npm run dev
```

| Dirección local | Uso |
|---|---|
| `http://localhost:3000` | Landing |
| `http://localhost:3000/app` | Espacio del agricultor |
| `http://localhost:3000/panel` | Panel de agrónomos y administradores |
| `http://localhost:4000/v1/health` | Estado del proceso API |
| `http://localhost:4000/v1/health/ready` | Comprueba la conexión y catálogo de Supabase |
| `http://localhost:4000/docs` | Documentación Swagger en desarrollo |

Para iniciarlos por separado: `npm run dev:api` y `npm run dev:web` en dos terminales. La landing funciona sin credenciales. Las pantallas que necesitan una cuenta muestran la configuración pendiente en lugar de simular una sesión.

En PowerShell de Windows, usa `npm.cmd` en estos comandos si la política de ejecución bloquea `npm.ps1`.

### 5. Ejecutar Flutter

```bash
cd apps/mobile
flutter pub get
flutter run --dart-define-from-file=config/local.json
```

**La URL de la API depende del dispositivo:**

| Entorno | `API_BASE_URL` |
|---|---|
| Emulador Android | `http://10.0.2.2:4000/v1` |
| Simulador iOS en la misma Mac | `http://localhost:4000/v1` |
| Teléfono físico | `http://IP_LOCAL_DE_TU_PC:4000/v1` en la misma red |
| Redmi de la demostración con el APK validado | `http://127.0.0.1:4001/v1` por túnel ADB al puerto 4002 de Windows |
| Producción | `https://tu-api.example/v1` |

`localhost` dentro de un teléfono apunta al propio teléfono. Para un dispositivo físico, actualiza `MOBILE_API_URL` y ejecuta `npm run setup` nuevamente; comprueba además que el firewall local permita llegar al puerto 4000.

Los proyectos Android/iOS incluyen cámara, ubicación y el enlace de retorno de autenticación. HTTP local está habilitado sólo para desarrollo; las compilaciones de distribución requieren HTTPS. Los permisos se solicitan al usar cada función. Los mapas y el clima necesitan conexión.

Para probar la versión web de Flutter, cambia `API_BASE_URL` a `http://localhost:4000/v1`, añade `http://localhost:8080` a `CORS_ORIGINS` de la API y ejecuta:

```bash
flutter run -d chrome --web-port 8080 --dart-define-from-file=config/local.json
```

### 6. Crear el primer administrador

Registra primero tu cuenta mediante la web o la app. Cuando su perfil exista, ejecuta en el SQL Editor, sustituyendo el correo:

```sql
update public.profiles
set role = 'admin'
where id = (
  select id from auth.users
  where email = 'TU_CORREO_REAL'
);
```

Actualiza la sesión y abre `/panel`. Desde allí puedes asignar roles y vincular agrónomos a cultivos. Un registro nuevo recibe siempre `farmer`; el cliente no puede elegir su rol. El sistema impide quitar o eliminar al último administrador mediante sus operaciones normales.

Para un proyecto de pruebas, `npm run setup:test-users -- --confirm` permite crear cuentas confirmadas de agricultor, agrónomo y administrador, con contraseñas aleatorias y verificación real de acceso. Requiere las migraciones y una clave de backend local; consulta **[docs/TEST_ACCOUNTS.md](docs/TEST_ACCOUNTS.md)**. No crea cuentas con la clave pública ni guarda contraseñas en Git.

## Organización

```text
agrocic/
  apps/
    web/       Next.js: landing, acceso, agricultor y panel
    api/       NestJS: controladores, validación, dominio y permisos
    mobile/    Flutter: Android, iOS y web de prueba
  assets/      Fotografías y logos WebP, manifiesto y prompts
  supabase/    Migraciones SQL, catálogos y configuración CLI
  scripts/     Configuración compartida y comprobación de recursos
  docs/        Arquitectura, API, flujos y pruebas
```

## Decisiones que mantienen los datos consistentes

1. **Una parcela activa gratuita y cinco Premium.** Las altas nuevas se limitan a café. La migración incremental del MVP conserva las parcelas existentes y sus historiales. Consulta las [respuestas y límites del MVP](docs/MVP_CAFE_20261201.md).
2. **Supabase Auth identifica; NestJS valida; PostgreSQL autoriza.** La API consulta usando el token del usuario. Las políticas de filas siguen aplicándose aunque alguien intente acceder directamente a la API de Supabase.
3. **Información incompleta y salud son conceptos separados.** Completar una ficha no incrementa una supuesta precisión ni mejora artificialmente el estado del cultivo.
4. **Registrar lo realizado requiere una acción explícita.** La guía de una labor no la marca como terminada. Un registro parcial se conserva como parcial. La tarea y su actividad se actualizan en una transacción.
5. **Los reintentos conservan el mismo UUID.** La cola local admite observaciones y labores. Un reenvío del mismo evento no crea otro registro. Un conflicto se muestra para resolverlo, sin afirmar que se sincronizó.
6. **Una revisión profesional se distingue del borrador.** El agricultor conserva sus notas y la respuesta del agrónomo se guarda por separado, con responsable y fecha.
7. **Las fotos son privadas.** La API valida los archivos y convierte fotografías a WebP; las vistas usan URLs firmadas de duración limitada.
8. **Los puntos son opcionales.** No desbloquean diagnósticos, dosis, alertas ni funciones esenciales.

## Imágenes

Hay **12 recursos WebP**, con un peso conjunto aproximado de **3 MB**, almacenados en `assets/images/`. Se copian a `apps/web/public/images/` y `apps/mobile/assets/images/`. `npm run check:assets` verifica el formato y la coincidencia de las tres ubicaciones mediante SHA-256.

Las fotos son imágenes ilustrativas generadas para AgroCIC, no registros reales de parcelas o agricultores. La imagen aérea de la landing se identifica como ejemplo; el mapa de una parcela real utiliza las coordenadas del usuario. Los prompts y el inventario están en `assets/prompts.json` y `assets/manifest.json`. Los iconos de instalación nativos utilizan PNG porque es el formato exigido por sus plantillas de plataforma; los recursos fotográficos y de marca de las interfaces permanecen en WebP.

```bash
npm run assets:sync
npm run check:assets
```

## Verificación y compilación

```bash
npm test
npm run typecheck
npm run build
npm run check:config -- --online
```

En `apps/mobile`:

```bash
flutter analyze
flutter test
flutter build web --dart-define-from-file=config/local.json
flutter build apk --release --dart-define-from-file=config/local.json
```

Para iOS, abre `ios/Runner.xcworkspace` en Xcode, configura tu equipo/firma y compila en macOS. Android release queda sin una clave privada de distribución: configura tu propio keystore para publicar. No se suministran firmas ni credenciales inventadas.

El workflow de `.github/workflows/ci.yml` comprueba web, API, políticas SQL y Flutter. Consulta **`docs/VALIDATION.md`** para distinguir las pruebas ejecutadas en esta entrega de las que debes ejecutar contra tu Supabase.

## Desplegar en Vercel

Importa el repositorio desde GitHub con **Root Directory** `./` y **Application Preset** `Services`. El archivo `vercel.json` ejecuta Next.js en `/` y la API NestJS en `/v1` bajo el mismo dominio. También enruta las peticiones web de `/agrocic-api` a la API. El contenedor de la API usa `Dockerfile.api`, que incluye Poppler y Tesseract en español.

En **Environment Variables**, configura estos valores para **Production** antes de desplegar:

| Variable | Valor |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` y `SUPABASE_URL` | URL del proyecto de Supabase que tiene las migraciones de AgroCIC |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` y `SUPABASE_PUBLISHABLE_KEY` | Clave pública del mismo proyecto |
| `PORT` | `4000` |

Para generar planes de fertilización, eliminar cuentas o guardar el texto extraído de los análisis, añade `SUPABASE_SERVICE_ROLE_KEY` como variable privada. Usa `CORS_ORIGINS` con orígenes HTTPS explícitos si otro sitio web necesita llamar a la API. Las peticiones de la web integrada usan el mismo origen.

Una vez asignado tu dominio HTTPS, ponlo como **Site URL** en **Supabase → Authentication → URL Configuration**. Autoriza `https://TU-DOMINIO/auth/callback` y `https://TU-DOMINIO/auth/restablecer` como **Redirect URLs**. Verifica `/`, `/v1/health`, `/agrocic-api/health/ready` y el acceso en `/app`. Las compilaciones de Flutter para producción pueden usar `https://TU-DOMINIO/v1` como `API_BASE_URL`.

El panel envía el APK directamente al almacenamiento privado de Supabase. La API verifica la firma y registra la versión antes de que el administrador pueda publicarla. Los otros adjuntos que atraviesan el contenedor siguen sujetos al [límite de solicitudes de Vercel](https://vercel.com/docs/functions/limitations).

Android y Windows comparten el número de versión de `apps/mobile/pubspec.yaml`. Aumenta también el código de compilación para cada entrega. Compila Windows con `flutter build windows --release` y la configuración HTTPS de producción. Ejecuta `scripts/build-windows-installer.ps1` con la ruta a `makensis.exe`, la carpeta `Release` de Flutter, la carpeta del runtime redistribuible de Visual C++ x64 y un directorio de salida nuevo. Publica `AgroCIC-Setup-x64.exe` en el tag `v<versión>` de GitHub. Registra la versión en `POST /v1/admin/platform/windows/release` con `version_name`, `version_code` y `download_format: "installer"`. La portada descarga el instalador registrado y la app consulta la versión al abrirse o volver al primer plano.

## Docker opcional

Si prefieres contenedores para web/API, tras completar `.env` y las migraciones:

```bash
docker compose up --build
```

Usa el mismo Supabase externo. Las variables `NEXT_PUBLIC_*` de Next.js se incorporan durante el build: si cambias la URL o la clave pública, reconstruye la imagen web. El teléfono necesita una dirección de API accesible desde su red. Al usar un dominio real, actualiza también `CORS_ORIGINS` en el archivo raíz `.env` con los orígenes de navegador autorizados. Los Dockerfiles se incluyen como configuración reproducible; la disponibilidad de Docker y sus compilaciones se indica en el informe de validación.

## Alcance y límites de esta entrega

- La orientación implementada utiliza reglas descriptivas y revisión humana. **No se presenta una foto como diagnóstico confirmado ni se calculan dosis automáticamente por clima.** Un proveedor de IA generativa no está conectado ni se exige una clave de IA para ejecutar el sistema.
- Las notificaciones son internas a la aplicación. El envío push con APNs/FCM no está implementado; FCM no es una dependencia de este proyecto.
- La cola sin conexión se reintenta mientras la app está abierta, al volver a la app y mediante sincronización manual. Los planes históricos y las guías revisadas se pueden guardar para consultarlos sin conexión. No se promete ejecución de sincronización con la aplicación cerrada. Conserva la sesión hasta enviar los pendientes.
- Los cursos iniciales son lecciones de texto con imágenes. Puedes gestionar el contenido desde el panel; no incluyen videos o certificaciones inventados.
- El motor registra solicitudes pendientes de configuración. Las fórmulas, dosis, fechas y recálculos requieren validación con el equipo agronómico.
- El funcionamiento de correo, Auth y Storage de **tu** proyecto necesita una comprobación final con tus credenciales y configuración. El repositorio no crea ni configura una cuenta Supabase en tu nombre.
- Las páginas legales son una base editable. Antes de una publicación pública, completa los datos del responsable y el canal de contacto (`CONTACT_EMAIL` en `.env`).

Más detalle: `docs/ARCHITECTURE.md`, `docs/API.md`, `docs/FLOWS.md` y `docs/VALIDATION.md`.
