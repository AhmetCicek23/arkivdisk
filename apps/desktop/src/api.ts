import { AppError, toUserError } from "./errors";

/** App içinde tek kapıdan çalışan, kilitli ve etiketli işlem çalıştırıcı. */
export type RunFn = <T>(
  key: string,
  label: string,
  fn: (api: ArkivDiskApi) => Promise<T>,
  opts?: {
    /** true: genel "çalışıyor" şeridi gösterme (ekranın kendi göstergesi var). */
    quiet?: boolean;
  },
) => Promise<T | undefined>;

export function getApi(): ArkivDiskApi | undefined {
  if (typeof window === "undefined") return undefined;
  return window.arkivDisk ?? window.diskYonetimi;
}

export function hasApi(): boolean {
  return !!getApi();
}

/**
 * Tüm window.arkivDisk çağrıları buradan geçer.
 * Hataları AppError'a çevirir (sade mesaj + teknik ayrıntı); ham IPC metni dışarı sızmaz.
 */
export async function invoke<T>(
  fn: (api: ArkivDiskApi) => Promise<T>,
): Promise<T> {
  const api = getApi();
  if (!api) {
    throw new AppError(
      "Masaüstü uygulamasına bağlanılamadı. Uygulamayı kapatıp yeniden açın.",
      "window.arkivDisk tanımlı değil",
    );
  }
  try {
    return await fn(api);
  } catch (err) {
    const u = toUserError(err);
    throw new AppError(u.message, u.detail);
  }
}

/** Opsiyonel (henüz bağlanmamış olabilecek) bir yöntemi güvenle al. */
export function requireMethod<K extends keyof ArkivDiskApi>(
  api: ArkivDiskApi,
  name: K,
): NonNullable<ArkivDiskApi[K]> {
  const fn = api[name];
  if (typeof fn !== "function") {
    throw new AppError(
      "Bu özellik uygulamanın bu sürümünde henüz etkin değil.",
      `window.arkivDisk.${String(name)} tanımlı değil`,
    );
  }
  return (fn as (...a: unknown[]) => unknown).bind(api) as NonNullable<
    ArkivDiskApi[K]
  >;
}

/** Olay aboneliği (tarama ilerlemesi vb.). Abonelik yoksa sessizce no-op döner. */
export function subscribe(
  fn: (api: ArkivDiskApi) => (() => void) | undefined,
): () => void {
  const api = getApi();
  if (!api) return () => undefined;
  try {
    return fn(api) ?? (() => undefined);
  } catch {
    return () => undefined;
  }
}
