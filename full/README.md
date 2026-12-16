# Edición completa de Windows y Linux

El [ZIP publicado](https://github.com/borjamoskv/babylon60-installer/releases/download/v5.1.0-full.4/Babylon60-v5.1.0-full-Windows-Linux.zip) contiene los ejecutables de las cuatro
plataformas. La instalación elige el conjunto adecuado, comprueba los hashes
y usa el perfil HTTP local de ERIDU. El punto de entrada de este perfil abre
el servidor en la interfaz de bucle local. Los servicios de macOS que usan
launchd y los sockets de dominio Unix quedan fuera de ese perfil.

## Procedencia

- [Compilación de los binarios](https://github.com/borjamoskv/babylon60-installer/actions/runs/49148847595) y [sumas de los doce ejecutables](native.json).
- [Instalaciones y pruebas de inferencia de la versión actual](https://github.com/borjamoskv/babylon60-installer/actions/workflows/agent-install.yml) y [SHA-256 de la descarga](release.sha256).

`native.py` verifica los archivos públicos de origen. Extrae de la edición
de macOS el servidor ERIDU, el panel, la telemetría y la implementación de
SharedManifest. Usa el código de inspección de Anvil incluido en esa edición
y la revisión pública de AXIOM-0 indicada en su archivo de procedencia.
`Cargo.lock` fija las dependencias de ERIDU. El flujo de compilación permite
volver a generar cada conjunto en su sistema operativo. Las recompilaciones
pueden dar hashes distintos si cambian los compiladores.

## Comprobar la publicación

Para ejecutar la prueba completa en los cuatro sistemas desde GitHub Actions,
selecciona **Full installation and real local inference** y **Run workflow**.
Cada trabajo descarga el ZIP publicado, compara su SHA-256, instala las
herramientas y los modelos en una carpeta temporal, comprueba el evento
inicial y vuelve a arrancar el servicio con los modelos locales.

## Verificar los modelos de escritorio

En los nuevos paquetes para Windows, Linux y ambos tipos de Mac, [model_pins.py](model_pins.py)
comprueba los manifiestos de Ollama y vuelve a calcular el SHA-256 de cada
archivo antes de arrancar ERIDU, incluso sin red. Incluye la configuración, los
pesos de ambos modelos, el proyector de visión y las capas auxiliares. Leer los
archivos añade tiempo al arranque. Si cambia un modelo, la instalación se detiene
y conserva los datos para su revisión.

Para actualizar los valores, contrasta los manifiestos de
[visión](https://registry.ollama.ai/v2/library/qwen3-vl/manifests/4b-instruct) y
[embeddings](https://registry.ollama.ai/v2/library/qwen3-embedding/manifests/0.6b)
con los archivos descargados en un entorno limpio. Revisa los cambios de modelo
y licencia antes de aprobarlos y vuelve a probar la instalación y el arranque sin red.
Los ZIP ya publicados en `v5.1.0-full.3` mantienen su contenido original.
