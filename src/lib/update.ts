import { Capacitor, registerPlugin } from "@capacitor/core";
import { APP_VERSION } from "./version";

interface UpdatePlugin {
  update(options: { url: string }): Promise<void>;
}

const plugin = registerPlugin<UpdatePlugin>("TurboDownloader");

export interface AvailableUpdate {
  version: string;
  url: string;
}

const MANIFEST_URL =
  "https://raw.githubusercontent.com/profilebiome/turbo-downloader/main/version.json";

function newer(remote: string, local: string): boolean {
  const a = remote.split(".").map((part) => Number.parseInt(part, 10) || 0);
  const b = local.split(".").map((part) => Number.parseInt(part, 10) || 0);
  for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
    const left = a[i] ?? 0;
    const right = b[i] ?? 0;
    if (left !== right) return left > right;
  }
  return false;
}

export function isAndroidApp(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android";
}

/** Comprueba si hay una versión nueva del APK publicada. */
export async function checkForUpdate(): Promise<AvailableUpdate | null> {
  if (!isAndroidApp()) return null;
  try {
    const response = await fetch(MANIFEST_URL, { cache: "no-store" });
    if (!response.ok) return null;
    const data = (await response.json()) as { version?: string; android?: string };
    if (data.version && data.android && newer(data.version, APP_VERSION)) {
      return { version: data.version, url: data.android };
    }
  } catch {
    /* sin red o sin manifiesto */
  }
  return null;
}

/** Descarga el APK nuevo y abre el instalador del sistema. */
export async function installUpdate(url: string): Promise<void> {
  await plugin.update({ url });
}
