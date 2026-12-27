import type { ReactNode } from "react";
import { publicShellState } from "@/lib/server";
import GlobalProviders from "@/components/GlobalProviders";
import { makeShellSnapshot } from "@/lib/shell-state";
export default async function PublicLayout({children}:{children:ReactNode}){
  const state=await publicShellState();
  return <GlobalProviders initial={makeShellSnapshot(state)}>{children}</GlobalProviders>;
}
