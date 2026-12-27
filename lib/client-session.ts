// No credentials are stored here. Remove only account-dependent app data
// and tus upload-resume records; guest shelf/history and reader preferences
// are distinct and intentionally survive logging in or out.
export const accountMarker = "moe:__active_account";
export type ClientStorage = Pick<
  Storage,
  "length" | "key" | "getItem" | "setItem" | "removeItem"
>;
export function clearAccountData(storage: ClientStorage) {
  const remove: string[] = [];
  for (let i = 0; i < storage.length; i++) {
    const k = storage.key(i);
    if (
      k &&
      (k.startsWith("moe:recent:") ||
        k.startsWith("moe:tus:") ||
        k.startsWith("tus::") ||
        k === accountMarker)
    )
      remove.push(k);
  }
  for (const k of remove) storage.removeItem(k);
}
export function transitionAccount(
  storage: ClientStorage,
  previous: string | null | undefined,
  next: string | null,
) {
  const persisted = storage.getItem(accountMarker);
  if (
    !next ||
    (!previous && persisted !== next) ||
    (previous !== undefined && previous !== null && previous !== next) ||
    (persisted && persisted !== next)
  )
    clearAccountData(storage);
  if (next) storage.setItem(accountMarker, next);
  return next;
}
