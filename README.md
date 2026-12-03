# Turbo Downloader

Interfaz y motor de descargas real para escritorio: descarga archivos HTTP/HTTPS por rangos en paralelo,
los escribe a disco, permite pausar y reanudar sin perder lo descargado y mide la velocidad real.
Diseño de dashboard en negro y rojo. La especificación del producto está en
[`goal-and-requirements.md`](./goal-and-requirements.md).

## Arrancar

```bash
npm install
npm run build     # compila la interfaz
npm run serve     # interfaz + motor real en http://127.0.0.1:5180/
```

Un solo proceso sirve la app y el motor. Las descargas se guardan en `downloads/` y el estado de la cola
se persiste en `downloads/.state.json` (al reiniciar, las tareas quedan en pausa y se reanudan a mano).

Desarrollo con recarga en caliente: `npm run dev` (solo interfaz; sin motor detrás la app entra en
**modo demo** y simula el progreso).

## Qué hace de verdad

- **Descargas HTTP/HTTPS segmentadas**: divide el archivo en hasta 16 rangos y los pide en paralelo.
- **Escritura directa a disco** por posición, sin cargar el archivo en memoria.
- **Pausa y reanudación**: al pausar se abortan las conexiones y se guardan los offsets; al reanudar se
  piden solo los bytes que faltan. El estado sobrevive a recargar y a reiniciar el servidor.
- **Modo turbo** (por defecto): sin límite de velocidad, sin tope de descargas simultáneas y 8 conexiones
  por archivo (4 con turbo apagado).
- **Límite de bajada real** aplicado en el motor.
- **Medición real** de velocidad instantánea y pico, que es lo que muestra la interfaz.

Comprobado en esta máquina: un ZIP de 34,188,182 bytes descargado desde nodejs.org con 8 conexiones
coincide **byte a byte** con el SHA-256 oficial de Node.js.

## Velocidad medida (benchmark reproducible)

`npm run bench` descarga 128 MB de prueba desde el propio servidor local y un archivo real remoto:

| Prueba | Conexiones | Media | Pico |
|---|---|---|---|
| Local 128 MB | 1 | 122.6 MB/s | 105.7 MB/s |
| Local 128 MB | 4 | 88.2 MB/s | 134.9 MB/s |
| Local 128 MB | 8 | 87.1 MB/s | 112.3 MB/s |
| Local 128 MB | 16 | 64.6 MB/s | 88.0 MB/s |
| Local 128 MB, límite 20 MB/s | 16 | 21.5 MB/s | 58.1 MB/s |
| Remoto nodejs.org 33 MB | 16 | 6.5 MB/s | 14.0 MB/s |

Lectura honesta de los datos: aquí el cuello de botella local es el disco, así que una sola conexión ya
satura y **más conexiones incluso estorban** (16 es un 47 % más lento que 1). El límite de 20 MB/s se
respeta (21.5 MB/s de media). En remoto manda el servidor y la conexión: 14 MB/s de pico con este enlace.

Por eso turbo usa **8 conexiones** y no 16: en redes con latencia ayuda, pero no hay ningún ajuste que
garantice «el más rápido del mundo». Lo que sí hace el motor es no poner límites artificiales, segmentar,
reanudar sin re-descargar y medir la velocidad real.

## Instalador .exe (Windows)

`public/downloads/TurboDownloader-Setup.exe` (37 MB) es un instalador real compilado con el compilador de
C# incluido en Windows (`.NET Framework`). Incluye la interfaz, el motor y **Node.js**, así que no pide
nada al usuario:

- Instala en `%LOCALAPPDATA%\Turbo Downloader` (sin permisos de administrador).
- Crea acceso directo en el menú Inicio y, opcionalmente, en el escritorio.
- `Turbo Downloader.exe` arranca el motor oculto, abre `http://127.0.0.1:5180/` y queda en la bandeja
  del sistema con «Abrir» y «Detener y salir».
- Instalación silenciosa: `TurboDownloader-Setup.exe /S /D=C:uta`.

Verificado: instalación silenciosa, arranque del motor instalado y descarga real de 4 MB escritos a disco.

## Página de descarga (roja y blanca)

`npm run site` sirve `site/` en **http://127.0.0.1:5190/** (roja y blanca, con botones de descarga,
tamaños y SHA-256 reales). `npm run landing` regenera la página tras cada build.

- En la red local: `http://192.168.1.47:5190/`
- Publicada temporalmente con Cloudflare Tunnel (sin cuenta, mientras el proceso siga vivo):
  `https://indicating-studio-readings-elite.trycloudflare.com`

El túnel solo expone la página y los archivos, nunca la API del motor.

## Paquetes descargables

| Plataforma | Enlace |
|---|---|
| Windows — instalador .exe | `http://127.0.0.1:5180/downloads/TurboDownloader-Setup.exe` |
| Windows — ZIP portable con motor | `http://127.0.0.1:5180/downloads/TurboDownloader-Windows.zip` |
| Linux (`install.sh` + lanzador) | `http://127.0.0.1:5180/downloads/turbo-downloader-linux.tar.gz` |
| HTML autónomo (sin motor, modo demo) | `http://127.0.0.1:5180/downloads/TurboDownloader.html` |

Los paquetes de Windows y Linux incluyen el motor: los ZIP/tar.gz requieren **Node.js 20+**; el
instalador .exe ya lo trae dentro. No hay APK: compilarla exige JDK + Android SDK, que no existen en esta
máquina; la alternativa es la versión web en Chrome (añadir a la pantalla de inicio).

## Estructura

```
server/index.mjs        motor real: API, rangos, pausa/reanudación, límite y SSE
src/App.tsx             estado de la interfaz, filtros, atajos y avisos
src/lib/api.ts          cliente del motor (REST + SSE)
src/lib/engine.ts       motor: modo real o demostración, con la misma interfaz
src/lib/seed.ts         datos de ejemplo (solo modo demo)
src/components/         cabecera, panel de KPIs, barra lateral, lista, detalle, diálogos
scripts/audit.mjs       auditoría con puppeteer + axe sobre el motor real
scripts/bench.mjs       benchmark de velocidad
scripts/package.mjs     HTML autónomo
scripts/artifacts.py    paquetes Windows/Linux
```

## Auditoría

`npm run audit` (con el servidor en marcha) recorre 1512×950, 1024×800, 390×844 y 756×475 en ambos
temas, guarda capturas en `.thinkrail/shots/` y comprueba: violaciones axe-core, errores de consola,
desbordes, pausa real contra el servidor, persistencia tras recargar, alta desde el diálogo, aviso de
descarga completada, modo turbo, atajo de Espacio y búsqueda móvil.

Última pasada: 0 violaciones axe en los cinco escenarios, 0 errores de consola, sin scroll horizontal y
todas las comprobaciones funcionales en verde.

## Limitaciones conocidas

- **Torrents**: no implementados; requieren libtorrent (motor nativo). La pestaña queda deshabilitada avisando.
- **APK de Android**: no se puede compilar aquí (sin JDK ni Android SDK). La app funciona en el navegador del móvil.
- **Sembrar/ratio**, **prioridad por archivo** y **límite por descarga**: pendientes.
- El modo demo (HTML autónomo sin servidor) simula el progreso: no descarga nada.
