# Habilitar el acceso y las cuentas de prueba

La clave pública no permite instalar tablas ni crear administradores. No hay contraseñas predeterminadas ni sesiones simuladas.

## 1. Instalar la base

En un proyecto nuevo, abre **SQL Editor** de Supabase y ejecuta el contenido completo de `supabase/bootstrap.sql` **una sola vez**. No lo repitas sobre una instalación existente. Si ya instalaste parte del esquema, usa las migraciones y su historial en lugar del bootstrap.

## 2. Configurar Auth

Para la web actual en el puerto 3002, en **Authentication → URL Configuration**:

- Site URL: `http://localhost:3002`.
- Redirect URLs: `http://localhost:3002/auth/callback`, `http://localhost:3002/auth/restablecer` y `io.agrocic.app://login-callback/`.
- Si abres la web usando la IP local, añade también las rutas `/auth/callback` y `/auth/restablecer` con ese origen.

Mantén habilitada la confirmación de correo para los registros normales. El script confirma únicamente las cuentas de prueba que crea con la API administrativa; no desactiva esa protección globalmente.

## 3. Crear las tres cuentas reales

En el archivo `.env` **de la raíz**, completa `SUPABASE_SERVICE_ROLE_KEY` con una clave secreta real de backend (`sb_secret_…` o la antigua `service_role`). Una clave enmascarada no funciona. No la pegues en el chat ni la añadas a la web, Flutter o Git.

Con la API local en marcha, ejecuta desde la raíz:

```powershell
npm.cmd run setup:test-users -- --confirm
```

El script verifica primero el catálogo, crea usuarios con la API oficial de Supabase Auth, asigna sus roles en `public.profiles` y comprueba sus contraseñas, perfiles y acceso a `/me`. Los correos son:

| Correo de acceso | Rol | Página |
| --- | --- | --- |
| `agricultor@agrocic.test` | Agricultor | `/auth/ingresar` → `/app` |
| `agronomo@agrocic.test` | Agrónomo | `/auth/ingresar?next=/panel` → `/panel` |
| `admin@agrocic.test` | Administrador | `/auth/ingresar?next=/panel` → `/panel` |

Las contraseñas son aleatorias y se guardan en **`.local/test-accounts.json`**, excluido de Git. Una cuenta solo está comprobada si su estado es `verified`. El script conserva ese archivo para reintentar y no sobrescribe cuentas ajenas ni sus contraseñas. Estos correos reservados no reciben mensajes de recuperación; las cuentas son exclusivamente de prueba y no deben utilizarse en producción.

Si prefieres no configurar una clave de backend local, después de instalar la base puedes crear usuarios en **Authentication → Users → Add user**, activar **Auto Confirm User** y asignar sus roles desde el SQL Editor con el procedimiento del README. No insertes usuarios directamente en las tablas internas de Auth.
