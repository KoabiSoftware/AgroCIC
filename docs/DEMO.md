# Demostración de AgroCIC

## Preparación

Usa las cuentas de prueba del proyecto Supabase vinculado y mantén las credenciales en el equipo. El APK validado está en `.local/demo-20261127/AgroCIC-1.0.0-1-arm64-qa.apk`. La salida original es `apps/mobile/build/app/outputs/flutter-apk/app-release.apk`.

| Servicio | Dirección de la ronda validada |
| --- | --- |
| Panel Next.js | `http://127.0.0.1:3003/panel` |
| API que usa el panel de validación | `http://localhost:4003/v1` |
| API de Windows que usa el Redmi | `http://127.0.0.1:4002/v1` |
| URL incorporada en el APK | `http://127.0.0.1:4001/v1` dentro del teléfono |

Si siguen abiertas las instancias de validación, comprueba ambas API en `/v1/health/ready` y abre el panel. La configuración local existente en `apps/web/.env.local` describe el entorno anterior (web 3002, API 4001). Las instancias de validación usaron variables de proceso para los puertos de la tabla.

Para recrear la demostración basta una API en el puerto **4002** para el panel y el Redmi. Primero instala las dependencias con `npm.cmd ci` y prepara la configuración local según el [README](../README.md). En una terminal PowerShell en la raíz, arranca:

```powershell
$env:PORT = '4002'
$env:CORS_ORIGINS = 'http://127.0.0.1:3003,http://localhost:3003'
npm.cmd run dev --workspace apps/api
```

En otra terminal PowerShell en la raíz, arranca el panel si el puerto está libre y no hay otra instancia de Next.js usando el mismo directorio:

```powershell
$env:NEXT_PUBLIC_SITE_URL = 'http://127.0.0.1:3003'
$env:NEXT_PUBLIC_API_URL = 'http://127.0.0.1:4002/v1'
npm.cmd run dev --workspace apps/web -- --port 3003
```

La API carga `apps/api/.env`. Para demostrar extracción de texto en un PNG nuevo, la API necesita `SUPABASE_SERVICE_ROLE_KEY` solo en ese archivo y Tesseract accesible por PATH con el modelo `spa`. La ronda usó el modelo local en `.local/tessdata` mediante `TESSDATA_PREFIX`. Para PDF la API también usa Poppler.

En PowerShell, consulta el identificador del Redmi y configura el túnel. Si usas depuración inalámbrica y el dispositivo ya está emparejado, ejecuta primero `adb connect IP:PUERTO` con la dirección vigente del Redmi.

```powershell
$adb = Join-Path $env:LOCALAPPDATA 'Android\Sdk\platform-tools\adb.exe'
& $adb devices -l
& $adb -s 'IDENTIFICADOR_DEL_REDMI' reverse tcp:4001 tcp:4002
& $adb -s 'IDENTIFICADOR_DEL_REDMI' reverse --list
```

Si el binario de ADB está en otro SDK, ajusta su ruta. El APK está firmado para pruebas locales. Si necesitas instalarlo sobre una copia compatible ya instalada, usa `adb -s IDENTIFICADOR_DEL_REDMI install -r RUTA_DEL_APK`.

## Guion por rol

1. **Administrador, en web.** Abre **Panel → Asignaciones**. Localiza **QA AgroCIC - Parcela de prueba** y muestra el agrónomo asignado. La ronda ya dejó esa asignación registrada. Para ensayar el alta en otro caso QA, pulsa **Asignar cultivo**, elige parcela y agrónomo, y guarda.
2. **Agrónomo, en otro perfil del navegador.** Abre **Panel → Revisar reportes**. En **Parcela**, selecciona la parcela QA. Abre **Servicios de la parcela → Soporte** y muestra la respuesta enviada. Para una demostración en vivo, escribe un mensaje nuevo de prueba y pulsa **Enviar**.
3. **Agricultor, en el Redmi.** Entra en **Inicio → Soporte de la parcela** y abre la respuesta. En **Inicio → Reportar con foto**, toma una foto, escribe una nota, pulsa **Revisar mi registro → Guardar reporte** y abre **Ver orientación y seguimiento** para consultarla. En **Inicio → Completar ficha** o **Ver mi ficha**, muestra la ubicación sintética guardada. Para ensayar un cambio, usa **Guardar cambios** y vuelve a abrir la ficha.
4. **Agricultor sin internet.** En **Aplicar → Registrar una labor**, prepara una actividad de observación de prueba. Apaga Wi-Fi y datos móviles y retira el túnel. Guarda y muestra **Pendiente de sincronización**. Restaura ambas conexiones, vuelve a conectar ADB si cambió el puerto, repón el túnel y pulsa **Intentar sincronizar**. Abre **Historial de labores** y verifica que aparece una sola vez. Si ADB es inalámbrico, coordina el apagado y la restauración desde la pantalla del teléfono o usa un enlace USB estable. El envío validado en esta ronda se hizo con el botón.

## Alcance del cierre

- **Funciona en la ronda cerrada.** Asignación y respuesta en web, lectura en el Redmi, foto guardada y abierta, ubicación sintética persistida y actividad sin internet sincronizada sin duplicados. [Evidencia y límites](VALIDATION.md)
- **Depende del cliente.** Las [siete decisiones](DECISIONES_CLIENTE.md) siguen abiertas. El cálculo conserva `pending_configuration` y no genera resultados hasta aprobar fórmulas y criterios.
- **Para uso fuera del entorno local.** Falta desplegar web y API en HTTPS, configurar URL pública, orígenes y redirecciones de Auth, preparar un APK firmado para distribución con esa API y repetir la validación en el entorno publicado. El APK de esta ronda requiere la laptop y el túnel.
