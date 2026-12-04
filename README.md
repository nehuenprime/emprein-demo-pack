# Emprein

**Emprein es una aplicación web para encontrar personas con quienes desarrollar una idea.** Está pensada para emprendedores, estudiantes y profesionales que buscan colaboradores para sus proyectos o quieren sumarse a uno.

El recorrido empieza en **Descubrir**, donde podés explorar perfiles de ejemplo y marcar los que te interesan. Si querés conversar con otra persona que ya tiene cuenta, podés iniciar un chat privado mediante un enlace de contacto.

[**Abrir la demo de Emprein**](https://emprein-demo.netlify.app/)

## Qué podés hacer

| Sección | Qué ofrece |
| --- | --- |
| **Descubrir y Matches** | Explorar tarjetas con perfiles, roles, habilidades e ideas de ejemplo. Marcar interés y recorrer el flujo de matches de la demo. |
| **Mi perfil** | Crear una cuenta con correo y contraseña, iniciar sesión con Google, editar tu perfil y conservar tu sesión al volver a la aplicación. |
| **Mensajes reales** | Abrir un chat con otra cuenta mediante un enlace o código de contacto. Los mensajes de texto y el historial se guardan en PostgreSQL. |
| **Chats de prueba** | Explorar la interfaz de chat con contactos ficticios, respuestas automáticas, audios y reacciones. |
| **Proyectos y Premium** | Recorrer las pantallas de demostración de proyectos y del plan Premium. |

Las cuentas reales se conectan por **enlace de contacto**. El catálogo de **Descubrir** y el flujo de **Matches** usan perfiles de ejemplo.

## Cómo probar un chat real

1. Iniciá sesión, entrá a **Mensajes → Mensajes reales** y copiá **Tu enlace de contacto**.
2. Compartí el enlace con otra persona. También podés abrirlo en una ventana privada e iniciar sesión con una segunda cuenta para hacer la prueba desde tu PC.
3. Si la otra persona tuvo que iniciar sesión, puede volver al chat desde **Abrir chat del enlace** en su perfil.
4. La otra cuenta envía el primer mensaje. La conversación aparece en tu bandeja de **Mensajes reales** y podés responder desde ahí.

## Tecnologías

| Tecnología | Uso en Emprein |
| --- | --- |
| **HTML, CSS y JavaScript** | Interfaz multipágina y funciones de la demo. |
| **TypeScript** | Integración de cuentas, perfiles y mensajería. |
| **Vite y Node.js** | Vite ejecuta el entorno de desarrollo y genera la compilación. Node.js ejecuta las herramientas del proyecto y permite servir la compilación en local. |
| **Supabase Auth y PostgreSQL** | Registro, inicio de sesión, perfiles y persistencia de mensajes. |
| **Supabase Realtime** | Actualización de la bandeja al recibir mensajes. |
| **Netlify** | Publicación de la demo web. |

La base de datos guarda los perfiles en `emprein_profiles` y los mensajes en `emprein_messages`. Las políticas de acceso de PostgreSQL permiten que cada participante vea y consulte sus propias conversaciones.


## Estructura del proyecto

| Ruta | Contenido |
| --- | --- |
| `index.html`, `pages/` y `css/` | Pantallas, navegación y estilos. |
| `script/` | Interacciones de la interfaz y funciones simuladas. |
| `src/account.ts`, `src/inbox.ts` | Cuentas, perfil y mensajería conectados a Supabase. |
| `supabase/migrations/` | Esquema, funciones SQL y permisos de la base de datos. |
| `vite.config.ts`, `server.mjs` | Configuración de compilación y servidor local. |
