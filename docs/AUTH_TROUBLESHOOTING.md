# Confirmación de correo, perfiles y conexión del teléfono

## El correo abre localhost en el teléfono

`localhost` en el teléfono es el propio teléfono, no la computadora. Además, Supabase usa su Site URL si el `redirect_to` solicitado no está en su lista de redirecciones permitidas.

En el proyecto de Supabase, abre **Authentication → URL Configuration**:

- Site URL para la web local actual: `http://localhost:3002`.
- Redirect URLs: `http://localhost:3002/auth/callback`, `http://localhost:3002/auth/restablecer` y **`io.agrocic.app://login-callback/`**.
- Si usas la web desde el teléfono, ábrela mediante la IP de la computadora y añade las mismas dos rutas web con ese origen. No uses localhost en ese caso.

Abre la confirmación de un registro móvil en el teléfono que tiene AgroCIC instalado. El sistema volverá a la app mediante su enlace nativo. Después de corregir la lista, solicita un **nuevo correo**; un enlace antiguo conserva su destino anterior.

La confirmación puede haberse completado antes de que el navegador falle al redirigir. Intenta iniciar sesión con tu cuenta existente antes de volver a registrarte. No hace falta desactivar la confirmación de correo.

## La cuenta existe, pero no carga su perfil

Supabase Auth (`auth.users`) y AgroCIC (`public.profiles`) son dos partes distintas. Si recibes `PGRST205`, falta el esquema de AgroCIC. Esto no significa que tu contraseña sea incorrecta ni que no tengas internet.

### Pasos en el panel, sin usar la terminal

1. Entra en <https://supabase.com/dashboard> con la cuenta propietaria y abre el proyecto conectado a AgroCIC. Para esta configuración local, su identificador es `xlrlagqgacbwipivqxva`.
2. Abre **SQL Editor → New query**. Primero ejecuta esta comprobación de sólo lectura con **Run**:

   ```sql
   select
     to_regclass('public.profiles') as profiles,
     to_regclass('public.crop_types') as crop_types,
     to_regclass('public.crops') as crops;
   ```

3. **Si las tres columnas devuelven NULL**, no existen esas tablas: puedes usar la instalación inicial. Si alguna existe, no ejecutes el bootstrap ni borres tablas; revisa cuáles migraciones faltan. Si las dos primeras migraciones ya están completas, aplica únicamente la tercera, como se indica abajo.
4. En tu computadora abre `C:\Users\KEY\agrocic\supabase\bootstrap.sql` con Bloc de notas o tu editor. Presiona **Ctrl+A → Ctrl+C** para copiar **todo el contenido**, desde `begin;` hasta `commit;` (puedes incluir también los comentarios).
5. Crea otra consulta vacía en **SQL Editor**, pega con **Ctrl+V** y pulsa **Run**. No pegues solamente la ruta del archivo, ni ejecutes las instrucciones una por una. La consulta crea las tablas, políticas, catálogo y perfiles de las cuentas ya registradas. No cambia sus contraseñas.
6. Si finaliza correctamente, verás una indicación de éxito, normalmente **Success. No rows returned**. **No vuelvas a ejecutarla**. Si aparece un error, conserva su texto completo y no intentes solucionarlo eliminando datos.
7. En **Table Editor**, el esquema **public** debe mostrar `profiles`, `crop_types`, `crops` y las demás tablas de AgroCIC. Vuelve a la web y pulsa **Volver a comprobar**. No necesitas registrarte otra vez.

### Autorizar el retorno del correo a la app

1. Dentro del **mismo proyecto**, abre **Authentication → URL Configuration**.
2. Para la web local, establece **Site URL** en `http://localhost:3002` y guarda ese cambio.
3. En **Redirect URLs**, pulsa **Add URL** y añade exactamente `io.agrocic.app://login-callback/`, incluida la barra final. Confirma con **Save URLs** o el botón de guardar que muestre el panel.
4. Añade también `http://localhost:3002/auth/callback` y `http://localhost:3002/auth/restablecer`. Conserva otras URLs válidas que ya uses.
5. **No pongas el enlace nativo como Site URL**. Va en la lista de **Redirect URLs**. No necesitas desactivar la confirmación de correo.
6. Abre el nuevo correo en el teléfono que tiene la app instalada. Si el enlace viejo ya confirmó tu cuenta, intenta iniciar sesión con tu contraseña existente; sólo solicita otro correo si sigue sin estar confirmada.

- Si todavía no instalaste ninguna tabla de AgroCIC, ejecuta **`supabase/bootstrap.sql` completo una sola vez** en el SQL Editor. Incluye el catálogo y la recuperación de perfiles para las cuentas que ya registraste. La operación se ejecuta en una transacción.
- Si ya aplicaste las migraciones anteriores, ejecuta únicamente **`supabase/migrations/202611100003_existing_profiles.sql`** o aplícala mediante la CLI y su historial. No repitas el bootstrap.
- La reparación crea los perfiles faltantes como `farmer`; no usa roles de metadatos, no cambia contraseñas y conserva roles profesionales y datos existentes.

Después de aplicar los cambios, pulsa **Volver a comprobar** en la web o la app. El primer administrador se asigna con el procedimiento del README, no desde un registro público.

## No tengo permisos al guardar un cultivo con coordenadas

El permiso GPS del teléfono y las políticas de Supabase son independientes. Escribir coordenadas manuales no necesita autorización GPS. Si el guardado devuelve un error de permisos con una instalación anterior, aplica únicamente `supabase/migrations/202611100004_crop_owner_visibility.sql` en el SQL Editor. No repitas el bootstrap. Esta migración corrige la lectura de la fila recién creada por su propietario; mantiene RLS, los roles y el aislamiento entre agricultores. No elimina registros ni modifica coordenadas existentes.

## Tengo internet, pero la API no responde

En desarrollo la API corre en la computadora, no en Supabase. La computadora debe permanecer encendida, con el backend activo, y el teléfono debe poder alcanzar `MOBILE_API_URL` en la misma red.

Si la web funciona y la app no, comprueba también si cambió la IP de la computadora. La dirección incluida en una APK instalada no cambia al editar `.env`. Consulta la IPv4 actual con `ipconfig`, actualiza `MOBILE_API_URL` en `.env`, ejecuta `npm.cmd run setup` para regenerar `apps/mobile/config/local.json` y vuelve a compilar/instalar con `npm.cmd run build:mobile:local-release`. Esta compilación actualiza también la excepción HTTP limitada a esa IP. No necesitas repetir el bootstrap ni cambiar tu contraseña. Para evitar este mantenimiento, utiliza una reserva DHCP en tu router o despliega la API en un dominio HTTPS estable; la versión local no es un despliegue público.

```powershell
npm.cmd run check:config -- --online
```

`/v1/health` comprueba el proceso; `/v1/health/ready` comprueba las tablas y el catálogo. Un `503` del servidor no prueba falta de internet. La aplicación distingue esos errores de los de transporte. Para uso fuera de esta red será necesario desplegar una API HTTPS pública y regenerar la configuración; una IP privada no es un despliegue público.
