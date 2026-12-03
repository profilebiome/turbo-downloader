---
id: turbo-downloader
type: goal-and-requirements
status: active
title: Turbo Downloader
tags: [descargas, windows, escritorio]
---

# Turbo Downloader

Gestor de descargas de escritorio para Windows, moderno y sin relleno: torrents y enlaces directos, con una pausa y reanudación que nunca pierden el progreso.

## Overview

Turbo Downloader reemplaza a uTorrent/BitTorrent como el cliente de descargas del día a día en un solo PC Windows. Hace lo que esos programas hacen (torrents por `.torrent` y magnet) y lo que no hacen bien (descargas directas HTTP/FTP con conexiones en paralelo), y lo hace con una interfaz moderna y sin publicidad. Su promesa central es la velocidad: cada descarga usa todos los recursos de red disponibles, y pausar o reanudar —incluso después de cerrar la app o apagar el equipo— retoma exactamente donde estaba.

Uso personal: un único usuario, sin cuentas, sin servidores y sin instalación corporativa.

## Problem

Quien descarga archivos grandes en Windows hoy usa uTorrent/BitTorrent: el cliente está lleno de publicidad y paquetes que no se pidieron, las descargas directas (HTTP/FTP) ni siquiera están cubiertas, y una descarga interrumpida o un reinicio obliga a empezar de cero. El resultado es una descarga lenta que hay que vigilar a mano y que castiga justo lo que más importa: los archivos grandes.

## Capabilities

- Descargar torrents (archivos `.torrent` y enlaces magnet) y enlaces directos HTTP/FTP desde una sola cola.
- Pausar y reanudar cualquier descarga sin perder progreso; el estado sobrevive al cierre de la app y al reinicio del equipo.
- Cola con prioridad: ordenar, mover y decidir qué se descarga primero.
- Límites de velocidad de subida y bajada, globales y por descarga.
- Vivir en la bandeja del sistema: cerrar la ventana no detiene las descargas y cada descarga terminada avisa con una notificación.
- Al completar un torrent, seguir sembrando hasta ratio 1.0 y detenerse ahí. _(propuesto, sin confirmar: se ofreció y no se respondió)_
- Interfaz moderna, sin publicidad, sin adware y sin paquetes adicionales en la instalación.

## Goals

- Saturar el enlace: una descarga directa de un archivo grande mantiene al menos el 90% del ancho de banda contratado durante toda la transferencia.
- Igualar o superar a uTorrent en el mismo torrent, con seeds suficientes, en la misma red.
- Reanudar sin re-descargar: tras cerrar la app o reiniciar el PC, ninguna descarga vuelve a bajar bytes que ya estaban completos.
- Empezar a descargar en menos de 10 segundos desde que se añade un enlace o se abre un `.torrent`.

## Non-Goals

- Mac y Linux: fuera de alcance; el producto es Windows.
- Publicidad, monetización o instalación de software de terceros.
- Distribución pública como producto: no hay cuentas, servidores ni actualizaciones automáticas gestionadas.

## Non-Functional Requirements

- El estado de la cola y el progreso de cada descarga se escriben en disco de forma atómica: un corte de luz o un cierre forzado no corrompe la cola ni reinicia archivos.
- Con la cola cargada de decenas de descargas, la ventana responde a la interacción sin bloqueos y el motor no satura la CPU.
- Hasta 16 conexiones en paralelo por descarga directa, con reintento y espera progresiva cuando el servidor responde 429/503 en lugar de fallar la descarga.
- Sin telemetría: nada de lo que descargas ni qué archivos tienes sale del equipo. _(inferido, sin confirmar)_

## Technology

| Aspecto | Decisión | Motivo |
|---|---|---|
| App de escritorio | Tauri 2 (núcleo Rust + UI web React/TypeScript) | Instalador ligero (~10–15 MB), consumo bajo y UI moderna sin el peso de Electron |
| Motor BitTorrent | libtorrent-rasterbar (a través de bindings Rust) | El motor más probado del ecosistema: es el de qBittorrent y el de uTorrent en su origen |
| Motor de descargas directas | Propio, por rangos HTTP con conexiones múltiples y reanudación por segmento | Las descargas segmentadas son la palanca de velocidad que uTorrent no tiene |
| Persistencia | Estado de cola y segmentos en disco (SQLite + archivos de control por descarga) | Sobrevive a reinicios sin re-descargar |
| UI | React + TypeScript sobre la ventana de Tauri | Curva conocida, componentes disponibles y un solo lenguaje para toda la interfaz |

## Alternatives Considered

- **qBittorrent** (https://www.qbittorrent.org/): cubre torrents de forma excelente, pero no descarga enlaces directos HTTP/FTP ni segmenta en paralelo; la descarga normal sigue en el navegador.
- **Gopeed** (https://gopeed.com/): HTTP, BitTorrent, magnet y HLS en un cliente moderno, pero es multiplataforma con Flutter y no apunta a la velocidad de un motor segmentado propio en Windows.
- **Motrix** (https://motrix.app/): misma idea (HTTP + torrent) sobre aria2, pero empaquetado en Electron: instalador y consumo de RAM mucho mayores.
- **aria2 + interfaz** (https://aria2.github.io/): el motor segmentado de referencia, pero es una herramienta de línea de comandos; las interfaces existentes son añadidos que no integran torrents, bandeja y notificaciones en una sola app de escritorio.
