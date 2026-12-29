# BABYLON 60 en ordenador, Android, iPhone y iPad

**[Abrir la versión publicada de BABYLON 60](https://borjamoskv.github.io/babylon60-installer/)** · Aplicación web instalable · 5.1.0

## Asistente de escritorio

En el ordenador, pulsa **Abrir mi espacio** para escribir de inmediato. **Personalizar** permite ponerle nombre, elegir la sección de inicio y mostrar ERIDU. También puedes cambiar estas opciones en **Configuración**. Si prefieres una ventana propia, pulsa **Instalar** antes de crear notas. Solo el navegador puede confirmar la instalación. Abre el nuevo icono antes de escribir.

En **Inicio**, escribe una nota y pulsa **Guardar nota** o ⌘ Intro (Ctrl Intro fuera de Mac). Las notas se añaden al registro sin edición posterior. Pulsa una entrada reciente para abrirla y ver su huella. Abre **Asistente** con ⌘ K o Ctrl K. Busca notas por palabras, incluso sin tildes, o elige una acción como comprobar el registro o exportar la base SQLite. La búsqueda lee todo el registro local y muestra hasta 50 coincidencias. Puedes acotarlas escribiendo más.

El asistente ejecuta acciones locales predefinidas. No consulta un modelo. El acceso básico funciona sin cuenta, terminal, suscripción ni claves de API. La web necesita conexión la primera vez, un navegador moderno con IndexedDB, WebAssembly y almacenamiento del sitio. Espera al aviso de disponibilidad sin conexión. Las notas no se sincronizan entre perfiles, direcciones ni instalaciones. La base y las exportaciones se guardan sin cifrar.

Si se interrumpe el acceso, comprueba los permisos del sitio y el espacio disponible. Conserva los datos y pulsa **Reintentar comprobación**. Si la verificación falla de nuevo, vuelve al mismo perfil y conserva sus archivos. Un problema de caché permite continuar con conexión. Al actualizar, espera a que se complete la nueva descarga y cierra todas las pestañas de la app antes de volver a abrirla.

## Instalación opcional

| Dispositivo | Instalación |
| --- | --- |
| [Mac con Safari](https://support.apple.com/es-es/104996) | Desde macOS 14, elige **Archivo → Añadir al Dock** y confirma. |
| Ordenador con Chrome o Edge | Elige **Instalar** y confirma la solicitud. Si no está disponible, utiliza el menú del navegador o continúa en la pestaña. |
| [Android con Chrome](https://support.google.com/chrome/answer/9658361?hl=es&co=GENIE.Platform%3DAndroid) | Abre la app y pulsa **Instalar**. También puedes abrir el menú ⋮ y elegir **Añadir a pantalla de inicio** e **Instalar**. |
| [iPhone o iPad con Safari](https://support.apple.com/es-es/guide/iphone/iphea86e5236/27/ios/27) | En **Compartir**, elige **Añadir a pantalla de inicio**, activa **Abrir como app web** si aparece y toca **Añadir**. |

**Abre el icono antes de guardar tu primera nota o descargar un modelo.** El sistema puede asignar espacios de datos distintos al navegador y a la app instalada. Necesitas conexión la primera vez. Espera al aviso de que la app está lista sin conexión.

## CORTEX

El primer arranque en cada espacio de datos crea el ledger SQLite y registra `installation.genesis` en la misma transacción de IndexedDB. Tras releer la base y comprobar la cadena, verás **Génesis #000001**, su fecha UTC y un sello cuyos 64 rayos dependen de la huella. Pulsa la huella para copiarla. Los siguientes arranques verifican el historial. Una base dañada detiene el arranque.

Desde **Ledger** puedes escribir notas, verificar la cadena y **exportar mcp_ledger.db**. Es una copia SQLite compatible con CORTEX 5.1.0 de escritorio. Conserva copias fuera del navegador. La base y su exportación carecen de cifrado propio. El sistema puede liberar almacenamiento y las sesiones privadas pueden perder los datos. Cada instalación mantiene su propio historial, sin sincronización automática ni restauración desde la app.

## ERIDU

En **Preparar ERIDU**, elige el modelo y pulsa **Descargar**. La descarga va directamente a Hugging Face. Mantén la app abierta y usa wifi. La app comprueba tamaño y SHA-256 antes de marcar el modelo como disponible en el almacenamiento privado del navegador (OPFS). Los archivos y las revisiones exactas figuran en [storage.js](src/storage.js).

| Modelo | Datos | Función |
| --- | ---: | --- |
| [Qwen3 0,6B](https://huggingface.co/unsloth/Qwen3-0.6B-GGUF) | 397 MB | Chat ligero |
| [Qwen3-VL 4B Instruct con proyector](https://huggingface.co/Qwen/Qwen3-VL-4B-Instruct-GGUF) | 2,95 GB | Chat y análisis de una imagen por mensaje |
| [Qwen3 Embedding 0,6B](https://huggingface.co/Qwen/Qwen3-Embedding-0.6B-GGUF) | 639 MB | Vector local de 1.024 dimensiones |

Si el navegador limita el espacio disponible, abre **Usar archivos del teléfono**. Guarda los GGUF enlazados en Archivos o Descargas y selecciónalos juntos. ERIDU comprueba las huellas y los abre en la sesión sin duplicarlos en OPFS. Para visión necesitas el modelo y su proyector. Después de cerrar la app puedes seleccionarlos de nuevo sin conexión.

Los dos modelos de escritorio suman unos **3,59 GB** de descarga. El navegador necesita espacio adicional y suficiente memoria para cargar el modelo activo. Los dispositivos con poca RAM pueden cerrar la app al cargar el modelo de visión. Prueba primero el chat ligero. Puedes quitar un modelo desde ERIDU sin alterar el ledger.

La inferencia se ejecuta en el dispositivo mediante [llama.cpp y wllama](https://github.com/ngxson/wllama) con WebAssembly. El navegador solicita la app a GitHub Pages y los modelos elegidos a Hugging Face. La app procesa localmente notas, mensajes, imágenes y archivos. ERIDU conserva el contexto reciente de texto en memoria hasta que vacíes la sesión, cambies de modelo o cierres la app. El historial de chat no se añade al ledger.

## Herramientas y alcance

- [AXIOM-0 y Anvil MIT](rust/README.md) evalúan expresiones de AXIOM y comprueban tipos y AST de Anvil en WebAssembly.
- **NEMESIS** comprueba paquetes M0. Elige la carpeta del paquete o sus 14 archivos. La firma usa la clave incluida en el paquete. Contrasta por separado la identidad del firmante.
- **SHARUR** inventaría cachés de compilación en una carpeta elegida por el usuario. Necesita un selector que conserve las rutas de carpeta.
- Esta edición usa APIs del navegador. La terminal del sistema, el servidor MCP para Codex, Ollama y la API HTTP de ERIDU en el puerto 1234 pertenecen a los [instaladores de escritorio](../README.md). La app web no instala servicios en segundo plano ni necesita un ordenador.

## Compilación y pruebas

Desde `mobile/` con Node 22.12+ y npm, ejecuta lo siguiente.

```sh
npm ci --ignore-scripts
npm run build
node --test tests/tools.mjs tests/files.mjs
npx playwright install chromium webkit
npx playwright test --browser=chromium --workers=1
npx playwright test --browser=webkit --workers=1
```

Para comprobar la inferencia real con todos los modelos, reserva varios GB de descarga y ejecuta la prueba opcional. Se desconecta el navegador tras la descarga y se vuelve a abrir la app.

```sh
B60_MODELS=compact,embedding,vision npx playwright test tests/mobile.spec.mjs --browser=chromium --workers=1
```

Para comprobar la exportación con el módulo Python público de BABYLON 60 instalado, define `B60_PYTHON=python3` al ejecutar `tests/ledger.spec.mjs`. Las pruebas de navegador automatizadas usan Chromium y WebKit con un tamaño de pantalla móvil. No certifican todos los dispositivos.

Sirve únicamente `dist/` por HTTPS o usa `npm run preview` en localhost. La instalación y la caché sin conexión requieren un contexto seguro. Al publicar una actualización, cierra las ventanas de la app y vuelve a abrirla para activar la nueva versión.

## Construcción aislada para escritorio con los recursos de la versión publicada

El flujo normal de Vite sigue usando el código fuente completo. Si las dependencias de desarrollo no están disponibles, se puede reutilizar la [web de la versión 5.1.0-full.4](https://github.com/borjamoskv/babylon60-installer/releases/tag/v5.1.0-full.4). Esta alternativa comprueba la huella SHA-256 del ZIP y conserva el motor de esa versión. Incluye index.html, desktop.css, desktop.js, studio.js, ziggurat.svg y la plantilla de caché. El empaquetador expone tres funciones de CORTEX del módulo ya compilado. Los nombres internos corresponden exclusivamente a ese ZIP. Si cambia la huella o falta el enlace con esas funciones, se detiene. Los cambios futuros en el motor requieren el flujo normal.

Desde mobile, usa Node 22.12 o posterior, unzip y una carpeta de salida nueva. Para la prueba hace falta Playwright y Chromium ya disponibles. La variable PLAYWRIGHT_MODULE admite el módulo local de Playwright y CHROME la ruta de su ejecutable. B60_PYTHON permite comprobar la copia SQLite con el motor de escritorio si ya está disponible en el entorno de prueba.

```sh
site=/ruta/Babylon60-v5.1.0-full.4-mobile-site.zip
work=$(mktemp -d)
node scripts/build-desktop.mjs "$site" "$work/web"
unzip -q "$site" -d "$work/base"
node tests/desktop.mjs "$work/web/dist" "$work/base" "$work/pruebas"
```

Sirve solo el contenido de web/dist en localhost o mediante HTTPS. Abrir directamente el index.html de dist impide el registro correcto de la aplicación web. La prueba simula el diálogo de instalación, la ventana independiente y el agente de usuario de Safari. Para confirmar una instalación real hay que completar el flujo del navegador y volver a abrir el icono.

## Edición portátil de notas

Abre **BABYLON-60.html** en una ventana normal de Chrome. Este archivo independiente contiene la interfaz, el código de CORTEX y SQLite. Se puede abrir sin servidor ni red. Incluye notas, búsqueda, historial, verificación y exportación. Para instalar una web en el Dock, usar herramientas o activar ERIDU, utiliza la edición web.

El HTML no contiene tus notas. Los datos se guardan en el navegador, en un registro separado de la web. El almacenamiento de archivos locales varía según el navegador. Conserva el mismo perfil y la ubicación del archivo. Evita información sensible. Exporta una copia SQLite antes de cambiar de entorno. La interfaz todavía no importa copias.

Para generar y probar el archivo a partir de la construcción aislada anterior, usa los mismos recursos ya disponibles.

```sh
node scripts/portable.mjs "$work/web"
node tests/portable.mjs "$work/web/BABYLON-60.html" "$work/pruebas-portatil"
```

La prueba abre el archivo mediante su URL local en un navegador sin interfaz ni red y lo vuelve a abrir en otra pestaña del mismo perfil temporal. No acredita la apertura desde Finder.
