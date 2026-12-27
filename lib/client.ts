import { createBrowserClient } from "@supabase/ssr";
import type { AuthChangeEvent, Session } from "@supabase/supabase-js";
import { clearAccountData, transitionAccount } from "./client-session";
type Config = { url: string; key: string };
let client: ReturnType<typeof createBrowserClient> | undefined;
let clientConfig: Config | undefined;
let unsub: (() => void) | undefined;
let knownAccount: string | null | undefined;
export function clearPrivateClientState() {
  if (typeof window === "undefined") return;
  try {
    clearAccountData(window.localStorage);
    clearAccountData(window.sessionStorage);
  } catch {
    /* storage can be disabled */
  }
  knownAccount = null;
}
export function browser(config: Config) {
  if (typeof window === "undefined") throw Error("Browser auth is client-only");
  if (
    client &&
    clientConfig?.url === config.url &&
    clientConfig?.key === config.key
  )
    return client;
  if (client) {
    unsub?.();
    void client.removeAllChannels();
    void client.auth.stopAutoRefresh();
    clearPrivateClientState();
  }
  clientConfig = { ...config };
  // Explicit project-keyed singleton, avoiding an SDK global that can
  // accidentally reuse the wrong project if configuration changes.
  client = createBrowserClient(config.url, config.key, { isSingleton: false });
  const { data } = client.auth.onAuthStateChange(
    (event: AuthChangeEvent, session: Session | null) => {
      if (
        ![
          "INITIAL_SESSION",
          "SIGNED_IN",
          "SIGNED_OUT",
          "TOKEN_REFRESHED",
          "USER_UPDATED",
        ].includes(event)
      )
        return;
      const next = session?.user?.id || null;
      try {
        transitionAccount(window.localStorage, knownAccount, next);
        transitionAccount(window.sessionStorage, knownAccount, next);
      } catch {
        /* account switching cannot depend on storage availability */
      }
      const changed = !!knownAccount && knownAccount !== next;
      knownAccount = next;
      if (changed) window.dispatchEvent(new Event("moe:account-changed"));
    },
  );
  unsub = () => data.subscription.unsubscribe();
  return client;
}
export { send, local, save } from "./client-data";
