import type { DownloadStatus } from "./types";

export type PrimaryAction = "pause" | "resume" | "retry" | "open" | "none";

/**
 * Única fuente de verdad de qué acción ofrece una descarga según su estado.
 * La usan la fila de la lista y el panel de detalle para no contradecirse.
 */
export function primaryActionFor(status: DownloadStatus): PrimaryAction {
  switch (status) {
    case "downloading":
    case "seeding":
    case "queued":
      return "pause";
    case "paused":
      return "resume";
    case "error":
      return "retry";
    case "completed":
      return "open";
    default:
      return "none";
  }
}

export function isActiveStatus(status: DownloadStatus): boolean {
  return status === "downloading" || status === "seeding";
}
