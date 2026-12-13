# Instalación con un agente local

[Abrir ChatGPT o Claude con las instrucciones preparadas](https://borjamoskv.github.io/babylon60-installer/agente/)

Elige el dispositivo y pulsa el nombre del asistente. La página incluye el texto público en el enlace. Puedes leerlo en **Ver instrucciones y otras opciones** antes de abrir el chat. La aplicación de destino decide si lo deja en borrador o inicia la conversación. Si se pierde el mensaje tras iniciar sesión, repite el clic. La copia y el archivo de texto siguen disponibles como alternativa.

Los enlaces solo incluyen las instrucciones públicas del dispositivo elegido. No incluyen el ledger, nombres de usuario, rutas personales ni credenciales. La URL puede quedar en el historial del navegador.

Un chat que carece de acceso al equipo guía al usuario. En dispositivos móviles el usuario añade la aplicación a la pantalla de inicio y elige sus modelos.

## Lanzadores de escritorio

La [petición para ordenador](../mobile/public/agente/ordenador.txt) incluye los enlaces a una revisión concreta de los dos lanzadores y sus huellas SHA-256. El agente debe comparar el archivo local con la huella antes de ejecutarlo. Un entorno de código alojado en la nube no instala software en el ordenador del usuario.

Cada lanzador selecciona el ZIP público de la versión `v5.1.0-full.3`, comprueba su SHA-256 antes de extraerlo y delega en el instalador oficial con el perfil completo. Se necesitan unos 15 GB libres y conexión a Internet. Para Linux hacen falta Bash, glibc, curl, unzip, sha256sum, tar, gzip y zstd. Para Windows se necesitan PowerShell y curl.exe.

| Sistema | Comprobación temporal | Instalación completa |
| --- | --- | --- |
| macOS 14+ Intel o Apple Silicon, Linux x64 o ARM64 | `bash install.sh --check` | `bash install.sh --install` |
| Windows x64 o Windows 11 ARM64 | `.\install.ps1` | `.\install.ps1 -Install` |

La comprobación descarga el ZIP y prueba el plan en una carpeta temporal. Devuelve `CHECK_OK`. La instalación crea `BABYLON-60-full.3` en la carpeta personal y devuelve `INSTALL_OK` tras ejecutar el instalador. Conserva el valor de `BABYLON_HOME` y los datos de CORTEX. Si el directorio de instalación ya existe, el lanzador se detiene antes de descargar o sobrescribir archivos.

Si se interrumpe una instalación, comprueba el origen de la carpeta existente. Para reanudar una instalación de confianza, ejecuta el instalador **dentro de la carpeta extraída** con `bash install.sh --profile full` o `.\install.ps1 -Profile full`. Un historial existente conserva su primer evento.

## Resultado que debe comunicar el agente

Comprueba la salida real de Génesis, la prueba de texto de ERIDU y las dimensiones del vector. Informa de los errores y de cualquier paso pendiente. El instalador acaba tras las pruebas. Para iniciar el servidor local de ERIDU, sigue el comando mostrado al terminar y visita [el panel local](http://127.0.0.1:1234/hud). La configuración de un cliente MCP sigue siendo opcional e independiente.

Las [pruebas de instalación](../.github/workflows/agent-install.yml) ejercitan la versión publicada en seis entornos limpios y comprueban que una segunda invocación conserva la carpeta existente. Al modificar un lanzador, actualiza en la petición su URL con el nuevo commit y su SHA-256 antes de publicar la guía.


## Actualizar los enlaces

Al cambiar los mensajes de `mobile/public/agente/`, ejecuta `node mobile/scripts/chat-links.mjs README.md` desde la raíz. Sin argumentos imprime la tabla para las notas de publicación. Para conservar la instalación en un clic, comprueba los cuatro destinos y mantén cada URL por debajo de 2.000 caracteres.
