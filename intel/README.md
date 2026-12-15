# BABYLON-60 para Mac Intel

[Descargar el ZIP de Intel](https://github.com/borjamoskv/babylon60-installer/releases/download/v5.1.0-full.4/Babylon60-v5.1.0-full-macOS-x86_64.zip) · [Consultar el SHA-256](release.sha256) · [Guía de instalación](../README.md#macos-con-intel-o-apple-silicon)

La edición Intel utiliza el mismo código de Génesis, el mismo ledger y los
mismos dos modelos que la edición de Apple Silicon. ERIDU ejecuta la
inferencia en la CPU. El destino de compilación es macOS 14. Las pruebas de
instalación se realizaron en Macs Intel con macOS 15 y macOS 26.

## Procedencia y verificación

- [Compilación y pruebas de ERIDU, AXIOM-0 y Anvil](https://github.com/borjamoskv/babylon60-installer/actions/runs/49151949001). El proceso compila la versión completa de ERIDU para macOS y verifica que los tres ejecutables incluyan código x86-64.
- [Compilación de las dos dependencias de Python](https://github.com/borjamoskv/babylon60-installer/actions/runs/49151948901). El instalador incluye los paquetes de cbor2 y cryptography para Python 3.12. La compilación enlaza OpenSSL de forma estática. Se conservan las versiones y los hashes de los archivos fuente de `uv.lock`.
- [Pruebas originales de los binarios en Intel](https://github.com/borjamoskv/babylon60-installer/actions/runs/49152728738). El ensayo usa una carpeta de usuario vacía, instala la edición completa dos veces y comprueba la primera fila del ledger. También verifica la respuesta del modelo, el vector de 1.024 dimensiones, la API y el panel local al reiniciar ERIDU.

El empaquetador verifica los [hashes de entrada](inputs.json) antes de
crear el ZIP. Para volver a probar la versión publicada desde GitHub Actions,
selecciona **Intel Mac installation and local inference** y **Run workflow**.
Cada ejecución verifica el SHA-256 de la descarga antes de instalarla.
