# AgroCIC móvil

Aplicación Flutter/Dart para el agricultor. Interfaz clara con acciones verde lima, estados cálidos, fotografías WebP locales y servicios conectados a la API NestJS y Supabase Auth. Android, iOS y web tienen proyectos de plataforma incluidos.

## Ejecutar

Requisitos: Flutter estable a partir de 3.47 con Dart 3.13 o compatible con el archivo de dependencias, Android Studio/SDK para Android y Xcode en macOS para iOS. La entrega se preparó con Flutter 3.47.9 / Dart 3.13.7.

1. Desde la raíz del monorepo, ejecuta la configuración indicada en el README principal (`npm run setup`), configura Supabase y arranca la API.
2. Comprueba `apps/mobile/config/local.json`. También puedes copiar manualmente `config/local.example.json`.
3. Desde esta carpeta:

```bash
flutter pub get
flutter run --dart-define-from-file=config/local.json
```

En Android Emulator, la API del ordenador anfitrión se alcanza con `http://10.0.2.2:4000/v1`. En un móvil físico, usa la IP local del ordenador o una API HTTPS accesible. Para Flutter web usa `http://localhost:4000/v1` y añade su origen al `CORS_ORIGINS` del backend.

```bash
flutter run -d chrome --web-port=8080 --dart-define-from-file=config/local.json
flutter analyze
flutter test
flutter build apk --debug --dart-define-from-file=config/local.json
flutter build web --dart-define-from-file=config/local.json
```

El APK de desarrollo usa la firma de depuración de Android. La firma de distribución y la cuenta de Apple para publicar pertenecen al propietario; el proyecto no incluye claves privadas de firma. Las compilaciones release normales requieren API HTTPS y una firma de distribución configurada. iOS utiliza `Info-Debug.plist` únicamente para Debug y conserva restricciones ATS en Release.

### Release para probar en el teléfono local

Desde la raíz del monorepo:

```powershell
npm.cmd run build:mobile:local-release
```

Compila Dart en **release/AOT para ARM64** y firma con el certificado de desarrollo existente para actualizar la app instalada sin desinstalar ni borrar sus datos. **No es una firma para publicar en Play Store**. Genera en `.local/` (ignorado por Git) una excepción de red limitada al host privado de `API_BASE_URL`; el resto sigue exigiendo HTTPS. Rechaza APIs HTTP públicas y URLs con credenciales. Supabase sigue usando HTTPS.

Salida: `apps/mobile/build/app/outputs/flutter-apk/app-release.apk`. Para instalar sobre la app existente, usa `adb install -r` y acepta la autorización del teléfono si aparece. Si el fabricante bloquea instalación USB, copia el APK a Descargas y ábrelo manualmente; no desinstales la app para actualizarla.

El **APK ya probado** se conserva aparte de esa carpeta de compilación. Contiene `http://127.0.0.1:4001/v1` como URL de API y usa `adb reverse tcp:4001 tcp:4002` para llegar a la API de Windows. El túnel puede requerir restablecerse tras una desconexión o al cambiar el puerto de depuración inalámbrica. Consulta la [guía de demostración](../../docs/DEMO.md) para la ubicación del APK y los comandos de la ronda cerrada.

### Paquete de Windows para Microsoft Store

Reserva el nombre AgroCIC en Partner Center y copia los valores de **Identidad del producto**. Desde la raíz del repositorio, indica la versión y el número de compilación de Windows, el ejecutable MakeAppx del Windows SDK y las DLL redistribuibles de Visual C++ x64.

```powershell
Push-Location apps/mobile
try {
    flutter build windows --release --build-name=$windowsVersion --build-number=$windowsBuild
    if ($LASTEXITCODE -ne 0) { throw 'Fallo la compilacion de Windows' }
} finally {
    Pop-Location
}
$package = @{
    MakeAppxPath = $makeAppxExe
    RuntimeDirectory = $vcRuntimeX64
    ReleaseDirectory = 'apps/mobile/build/windows/x64/runner/Release'
    OutputDirectory = '.local/windows-store'
    PackageName = $packageIdentityName
    Publisher = $packageIdentityPublisher
    PublisherDisplayName = $publisherDisplayName
}
.\scripts\build-windows-store.ps1 @package
```

Microsoft firma el MSIX tras la certificación y gestiona las actualizaciones de esa edición. Tras publicar, enlaza la ficha de Microsoft Store desde la portada para las nuevas instalaciones de Windows.

AgroCIC en Windows abre la interfaz publicada en un control Microsoft Edge WebView2. El acceso, los datos y los formularios se sirven desde la web. El perfil de WebView2 conserva la sesión entre aperturas.

## Variables públicas

| Variable | Uso |
| --- | --- |
| `SUPABASE_URL` | URL del proyecto Supabase. |
| `SUPABASE_PUBLISHABLE_KEY` | Clave publicable; nunca la `service_role`. |
| `API_BASE_URL` | URL completa terminada en `/v1`. |
| `AUTH_REDIRECT_URL` | `io.agrocic.app://login-callback/` para Android/iOS. |

Registra el deep link anterior y el origen web de desarrollo en Supabase Auth → URL Configuration → Redirect URLs. El registro, la confirmación del correo, recuperación de contraseña y cambio de contraseña usan Supabase. Los enlaces de recuperación abren el formulario de nueva contraseña mediante `AuthChangeEvent.passwordRecovery`.

## Flujos implementados

- Bienvenida, inicio de sesión, registro con confirmación de correo, recuperación y actualización de contraseña.
- Alta de cultivo en tres pasos: especie, datos de la parcela, ubicación opcional. GPS a petición del usuario con búsqueda visible, movimiento animado del mapa, marcador pulsante, precisión aproximada y actualizaciones mientras esa pantalla está en primer plano. La edición manual o un toque en el mapa detienen el seguimiento para no sobrescribir el punto elegido. Mapa OpenStreetMap con atribución; no mide el área de la parcela ni solicita ubicación en segundo plano.
- Selector de parcela, edición de ficha/fotografía y archivo. Las nuevas altas son de café y la cuenta gratuita permite una parcela activa.
- Inicio con datos pendientes, acciones de observación, labores, ficha e historial. Los datos incompletos no se presentan como enfermedad ni como precisión.
- Estado de parcela y cultivo, incidencia o visita sin novedades, cámara/galería, revisión previa, guardado, orientación basada en reglas, solicitud de revisión, seguimiento y respuesta profesional.
- Agenda, solicitudes de cálculo pendientes, historial de planes, análisis de suelo privados, soporte con mensajes, producción, gastos y registro explícito de aplicación completa, parcial o no realizada.
- Historial y exportación CSV, datos climáticos de la ubicación consultados a través de la API.
- Desafíos opcionales, puntos e insignias derivados de registros reales.
- Perfil, fotografía privada, preferencias, notificaciones en la aplicación, sincronización, cierre de sesión y eliminación de cuenta confirmada.
- Biblioteca técnica descargable y capacitaciones con avance persistente. Un avance de lectura nunca marca como realizada una labor de campo.

Las vistas de cámara se apoyan en la cámara nativa; los estados vacío/carga/error y las variantes expandida/compacta forman parte de los flujos, no de imágenes estáticas. No hay modo de datos ficticios ni botones que simulen guardar.

## Sin conexión

`OfflineQueue` guarda únicamente reportes y labores con UUID generado antes del primer intento. Las fotos pendientes se conservan junto al registro y se suben al reintentar. La API convierte las fotografías a WebP. Si un POST tuvo éxito pero se perdió la respuesta, el UUID permite que el servidor reconozca el registro sin duplicarlo.

La cola y una caché del inicio se guardan por usuario en este dispositivo. El total serializado de la cola se limita a 8 MiB en móvil y 2 MiB en web; si se alcanza el límite o el almacenamiento rechaza la escritura, se muestra un error y no se confirma un guardado local. No se guardan contraseñas ni tokens manualmente; la sesión la administra el SDK de Supabase. Los errores 4xx se muestran como errores y no se presentan como un guardado sin conexión. Las fotografías/observaciones en la cola no tienen cifrado adicional de aplicación: utiliza el bloqueo y protección del dispositivo.

La cola se reintenta mientras la app está abierta y al volver al primer plano. Los planes históricos y las guías, incluidas sus ilustraciones, se pueden guardar para consulta local. También hay un botón manual. No se promete ejecución en segundo plano cuando el sistema cierra la app. Si el usuario cierra sesión con registros pendientes, se advierte que esos datos locales se eliminarán. La cola nunca se envía con la identidad de otra cuenta.

## Arquitectura

```text
lib/
  core/       configuración, modelos, API, sesión, cola y tema
  screens/    acceso, cultivos, inicio, reportes, labores, progreso, perfil, aprendizaje
  widgets/    componentes reutilizables y estados de carga/error
  main.dart   inicialización, configuración y puerta de sesión
```

Supabase autentica; la API valida la sesión, aplica reglas y accede a datos/archivos con políticas RLS. Los recursos de marketing de `assets/images/` son WebP. Los iconos obligatorios de Android/iOS/web conservan los formatos exigidos por cada plataforma.

## Verificación

`test/offline_queue_test.dart` verifica reintentos con UUID estable, aislamiento por cuenta, limpieza al salir y tratamiento de errores de validación/permisos. `test/configuration_test.dart` comprueba que la configuración ausente no cree una sesión ficticia. El estado real de las verificaciones ejecutadas se documenta en el informe de entrega del monorepo.

Para comprobar autenticación, correo, cámara, GPS, subida privada y sincronización contra datos reales se necesita el proyecto Supabase configurado. No hay credenciales ni un proyecto Supabase remoto en esta entrega.
