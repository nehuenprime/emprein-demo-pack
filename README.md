# Emprein

Demo web multipágina con cuentas y mensajes de texto privados. TypeScript y Vite compilan la aplicación. Node.js sirve la compilación y Supabase gestiona autenticación, PostgreSQL y eventos de mensajes.

## Puesta en marcha

1. Instalá Node.js 22.12 o superior. En la carpeta `Emprein`, ejecutá `npm ci`.
2. Creá un proyecto de Supabase. En el editor SQL ejecutá una vez el contenido de `supabase/migrations/20261202000000_cuentas_y_mensajes.sql`. Esa migración crea los perfiles, los mensajes, las políticas de acceso y la publicación para recibir mensajes. Si usás la CLI de Supabase, podés aplicar la misma migración con `supabase db push` en tu proyecto vinculado.
3. Copiá `.env.example` como `.env.local`. Completá la URL del proyecto y su clave **publishable**. Estas variables se incluyen en el código del navegador. Reservá las claves de servidor y de administración para Supabase.
4. En **Authentication → URL Configuration**, configurá el **Site URL** con el origen de la aplicación. Para desarrollo agregá `http://localhost:5173/pages/perfil.html` a **Redirect URLs**. Para la compilación local agregá `http://localhost:4173/pages/perfil.html`. En un sitio publicado agregá la URL HTTPS exacta de `pages/perfil.html`, incluida la ruta base si corresponde. Usá el mismo host y puerto al entrar a Emprein y al confirmar el correo.
5. En **Authentication**, habilitá el proveedor **Email** y **Confirm email**, y configurá un mínimo de 8 caracteres para la contraseña. Configurá un SMTP propio para registrar personas externas al equipo del proyecto. Con PKCE, para completar el acceso desde el enlace de confirmación usá el mismo navegador y dispositivo donde se inició el registro.
6. En Google Cloud configurá un cliente OAuth de tipo **Web application**. En **Authorized redirect URIs** agregá la URL de callback de Supabase que aparece al configurar el proveedor Google, por ejemplo `https://<proyecto>.supabase.co/auth/v1/callback`. En **Authentication → Providers → Google** de Supabase, habilitá Google e ingresá el Client ID y Client Secret. Si la pantalla de consentimiento está en modo de prueba, agregá las cuentas de prueba en Google Cloud.
7. Ejecutá `npm run dev` y abrí `http://localhost:5173`. Para ejecutar la compilación, usá `npm run build` seguido de `npm start` y abrí `http://localhost:4173`. El servidor acepta `HOST` y `PORT`. Para probar con alguien desde otro dispositivo, publiquen la misma compilación y entren por una URL HTTPS compartida.

Sin `.env.local`, podés recorrer la demo y usar los chats simulados. Para habilitar las funciones reales, completá la configuración antes de compilar. Los perfiles de la demo anterior eran locales y cada persona debe crear su cuenta real.

## Cómo probar con dos personas

1. Abrí **Mi perfil**. En un navegador creá una cuenta con correo y confirmala. En otro navegador o perfil independiente, iniciá sesión con Google o registrá otro correo.
2. Entrá a **Mensajes → Mensajes reales** en la primera cuenta y copiá **Tu enlace de contacto**. Abrilo con la segunda cuenta o pegalo en **Enlace o código de la otra persona**.
3. Enviá un mensaje, respondé desde la otra cuenta y recargá ambas páginas. Las dos cuentas deben conservar sus sesiones y el historial. Una tercera cuenta debe tener su propia bandeja vacía.
4. **Chats de prueba** conserva los contactos simulados, audios, reacciones y respuestas automáticas. **Mensajes reales** guarda mensajes de texto. Los matches, proyectos y Premium continúan como funciones de la demo.

## Archivos modificados

| Archivos | Cambio |
| --- | --- |
| `index.html`, `pages/{configuracion,matches,premium,proyectos,perfil,mensajes}.html` | Cargan la sesión compartida. Perfil y Mensajes incorporan los formularios y la bandeja reales. |
| `script/common.js`, `script/perfil.js` | Integran la sesión y el perfil real. Dejan de usar las cuentas locales de la demo. |
| `script/premium.js` | Conserva el plan de prueba por cuenta en el navegador. |
| `css/mensajes.css`, `css/perfil.css` | Adaptan el acceso con Google y la bandeja real al diseño existente. |

## Archivos agregados

| Archivos | Función |
| --- | --- |
| `src/main.ts`, `src/supabase.ts` | Punto de entrada y cliente Supabase. |
| `src/account.ts`, `src/inbox.ts` | Registro, login, Google, perfil, sesión y mensajería. |
| `supabase/migrations/20261202000000_cuentas_y_mensajes.sql` | Tablas PostgreSQL, permisos, políticas por usuario, funciones de contactos y Realtime. |
| `package.json`, `package-lock.json`, `tsconfig.json`, `vite.config.ts`, `server.mjs` | Dependencias, compilación TypeScript y servidor Node.js. |
| `.env.example`, `.gitignore`, `README.md` | Configuración y guía de arranque. |

## Referencias

- [Google en Supabase Auth](https://supabase.com/docs/guides/auth/social-sign-in/auth-google)
- [Configuración de URLs de redirección](https://supabase.com/docs/guides/auth/redirect-urls)
- [Flujo PKCE](https://supabase.com/docs/guides/auth/sessions/pkce-flow)
- [SMTP personalizado](https://supabase.com/docs/guides/auth/auth-smtp)
