# AgroCIC · Web

Next.js App Router, React y TypeScript. La landing usa una paleta crema, verde bosque y naranja. El espacio de trabajo usa carbón, lima y naranja, a juego con la app móvil. Las fotografías y marcas se sirven desde `public/images/` en WebP.

## Arranque

Desde la raíz del repositorio, configura el proyecto siguiendo el README principal y ejecuta:

```bash
npm install
npm run dev:web
```

La API debe estar ejecutándose en la dirección de `NEXT_PUBLIC_API_URL`. Copia `.env.example` a `.env.local` cuando configures las variables manualmente. Reinicia Next después de modificar variables públicas. Para producción, estas variables deben estar definidas antes de compilar.

```bash
npm run build -w @agrocic/web
npm run start -w @agrocic/web
```

## Configuración pública

| Variable | Propósito |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | URL del proyecto Supabase. |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Clave publicable, nunca `service_role`. |
| `NEXT_PUBLIC_API_URL` | URL de NestJS, incluyendo `/v1`. |
| `NEXT_PUBLIC_CONTACT_EMAIL` | Correo opcional mostrado en la página de contacto. |

Agrega en Supabase Auth las URLs de redirección de tu despliegue, incluyendo `/auth/callback` y `/auth/restablecer`. En desarrollo pueden utilizar `http://localhost:3000`. La confirmación del correo y recuperación dependen de la configuración de correo de tu proyecto Supabase.

La landing se puede visitar sin credenciales. Las áreas privadas muestran instrucciones cuando falta la configuración; no reemplazan los datos reales por resultados simulados.

## Rutas

| Ruta | Contenido |
| --- | --- |
| `/` | Landing responsive, carrusel de cultivos, vista interactiva ilustrativa, preguntas frecuentes. |
| `/auth/ingresar` | Inicio de sesión con correo y contraseña. |
| `/auth/registro` | Registro y confirmación de correo. |
| `/auth/recuperar` | Solicitud de recuperación. |
| `/auth/restablecer` | Cambio de contraseña desde el enlace recibido. |
| `/auth/callback` | Retorno de la confirmación del correo. |
| `/app` | Cultivos, observaciones y fotos, tareas, labores, planes, exportación CSV, clima, aprendizaje, perfil, preferencias y eliminación de cuenta. |
| `/panel` | Revisión agronómica; para administradores, asignaciones, roles, catálogo, cursos y guías. |
| `/privacidad`, `/terminos`, `/contacto` | Información del servicio y textos que el responsable debe adaptar para publicar. |

## Conexión y permisos

Supabase Auth mantiene la sesión del navegador. `src/lib/api.ts` adjunta su access token a la API NestJS; la autorización efectiva está en NestJS y en las políticas RLS de Supabase. El perfil decide qué controles se muestran, pero esos controles no sustituyen los permisos del servidor. Ninguna clave de servicio pertenece al navegador. Cada cliente API queda vinculado a la identidad y generación de sesión que abrió el formulario. Al cambiar de cuenta se abortan solicitudes, se descartan respuestas antiguas y se desmontan los formularios privados, incluida la recuperación de contraseña. La renovación de token de la misma cuenta conserva esa identidad; ninguna petición se reintenta con el token de otra persona.

Los formularios usan el contrato de `docs/CONTRACT.md`. Una labor realizada se registra por el endpoint de actividades, que actualiza la tarea de forma transaccional. Un plan y un reporte solicitan revisión mediante endpoints separados. El estado profesional no se cambia desde el formulario del agricultor.

Las fotos se envían como multipart a NestJS, que valida y convierte las imágenes a WebP. Los documentos y fotos se abren con URLs firmadas. Los campos opcionales vaciados al editar un cultivo se envían como `null`; las coordenadas se guardan siempre juntas.

La orientación inicial usa reglas y guías de la plataforma; los reportes muestran las guías relacionadas y las revisiones profesionales por separado. Esta web no afirma diagnósticos automáticos ni porcentajes de precisión.

## Validación

```bash
npm run typecheck -w @agrocic/web
npm run test -w @agrocic/web
npm run build -w @agrocic/web
```

Las pruebas de aislamiento usan respuestas asíncronas diferidas para comprobar cambios A→B y A→B→A, solicitudes tardías de perfil, escritura de perfil y contraseña, cierre de sesión y renovación de token.

La verificación completa de registro, correo, carga de archivos y RLS contra tu proyecto requiere configurar Supabase y ejecutar sus migraciones. El README principal documenta las comprobaciones realizadas y los pasos pendientes del entorno.
