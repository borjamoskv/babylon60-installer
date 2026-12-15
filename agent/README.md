# Instalación con un agente local

[Abrir ChatGPT o Claude con las instrucciones preparadas](https://borjamoskv.github.io/babylon60-installer/agente/)

Elige el dispositivo y pulsa el nombre del asistente. La página incluye el texto público en el enlace. Puedes leerlo en **Ver instrucciones y otras opciones** antes de abrir el chat. La aplicación de destino decide si lo deja en borrador o inicia la conversación. Si se pierde el mensaje tras iniciar sesión, repite el clic. La copia y el archivo de texto siguen disponibles como alternativa.

Los enlaces solo incluyen las instrucciones públicas del dispositivo elegido. No incluyen el ledger, nombres de usuario, rutas personales ni credenciales. La URL puede quedar en el historial del navegador.

Un chat que carece de acceso al equipo guía al usuario. En dispositivos móviles el usuario añade la aplicación a la pantalla de inicio y elige sus modelos.

## Lanzadores de escritorio

La [petición para ordenador](../mobile/public/agente/ordenador.txt) incluye los enlaces a una revisión concreta de los dos lanzadores y sus huellas SHA-256. El agente debe comparar el archivo local con la huella antes de ejecutarlo. Un entorno de código alojado en la nube no instala software en el ordenador del usuario.

Cada lanzador selecciona el ZIP público de la versión `v5.1.0-full.4`, comprueba su SHA-256 antes de extraerlo y verifica el script de modelos incluido. Para usar un ZIP ya descargado, apunta `BABYLON_INSTALLER_ARCHIVES` a la carpeta que lo contiene. Se aplica la misma verificación de SHA-256. El lanzador instala uv 0.12.0 de forma temporal y verifica los archivos de los dos modelos al iniciar ERIDU. Se necesitan unos 15 GB libres y conexión a Internet. Para Linux hacen falta Bash, glibc, curl, unzip, sha256sum, tar, gzip y zstd. Para Windows se necesitan PowerShell y curl.exe.

| Sistema | Comprobación temporal | Instalación completa |
| --- | --- | --- |
| macOS 14+ Intel o Apple Silicon, Linux x64 o ARM64 | `bash install.sh --check` | `bash install.sh --install` |
| Windows x64 o Windows 11 ARM64 | `.\install.ps1` | `.\install.ps1 -Install` |

La comprobación descarga el ZIP y prueba el plan en una carpeta temporal. Devuelve `CHECK_OK`. La instalación crea `BABYLON-60-full.4` en la carpeta personal y devuelve `INSTALL_OK` tras ejecutar el instalador. Conserva el valor de `BABYLON_HOME` y los datos de CORTEX. Si el directorio de instalación ya existe, el lanzador se detiene antes de descargar o sobrescribir archivos.

## Si la instalación falla

Si el lanzador detecta un fallo después de crear su carpeta, aparta la copia
incompleta en una ruta que comienza por `.babylon60-failed` y muestra su ubicación.
Revisa los registros antes de reintentar. Un corte de corriente puede dejar la
carpeta en su sitio. En ese caso consérvala y comprueba su origen antes de moverla.
Los eventos de CORTEX ya persistidos permanecen en el historial.

## Desinstalar y conservar una copia

Cierra ERIDU y los clientes que usen esta instalación. Desde fuera de la carpeta
de la aplicación, usa el mismo lanzador verificado que descargaste para instalar.

| Sistema | Comando |
| --- | --- |
| macOS y Linux | `bash install.sh --uninstall` |
| Windows | `.\install.ps1 -Uninstall` |

El comando solo retira instalaciones que este lanzador marcó como completas.
Rechaza carpetas ajenas, enlaces y versiones anteriores sin marca. Mueve la
carpeta a la ruta de respaldo indicada en la salida. Esta operación es reversible
y **no libera el espacio del respaldo**. Para restaurarla, devuelve la carpeta
indicada a `BABYLON-60-full.4` en tu carpeta personal si ese destino sigue libre.
Conserva el directorio de datos externo, los modelos en el respaldo y la
configuración de clientes. Mantén `BABYLON_HOME` fuera de la aplicación.

## Resultado que debe comunicar el agente

Comprueba la salida real de Génesis, la prueba de texto de ERIDU y las dimensiones del vector. Informa de los errores y de cualquier paso pendiente. El instalador acaba tras las pruebas. Para iniciar el servidor local de ERIDU, sigue el comando mostrado al terminar y visita [el panel local](http://127.0.0.1:1234/hud). La configuración de un cliente MCP sigue siendo opcional e independiente.

Las [pruebas de instalación](../.github/workflows/agent-install.yml) usan los ZIP candidatos en los PR y las descargas públicas en `main`. En seis entornos limpios comprueban que una segunda invocación conserva la carpeta existente. Al modificar un lanzador, actualiza en la petición su URL con el nuevo commit y su SHA-256 antes de publicar la guía.


## Actualizar los enlaces

Al cambiar los mensajes de `mobile/public/agente/`, ejecuta `node mobile/scripts/chat-links.mjs README.md` desde la raíz. Sin argumentos imprime la tabla para las notas de publicación. Para conservar la instalación en un clic, comprueba los cuatro destinos y mantén cada URL por debajo de 2.000 caracteres.
