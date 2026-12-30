import type { Fields, Person, State } from "./model";
import { supportEnabled } from "./support-toggle";
export type ShellSearchItem = { id:string; kind:string; title:string; search:string; cover:string; description:string; href:string };
// Keep the existing local search index compact; only use public catalog text.
export function searchDescription(data: Fields): string {
  const plain=(data.description || data.synopsis || "").replace(/<[^>]*>/g," ").replace(/&nbsp;|\s+/g," ").trim();
  if(plain.length<=420)return plain;
  const end=plain.lastIndexOf(" ",419);
  return plain.slice(0,end>320?end:419).trimEnd()+"…";
}
type Config = {url:string;key:string};
export type ShellSnapshot = {
  settings: Fields;
  member: string|null;
  avatar: string;
  admin: boolean;
  owner: boolean;
  alerts: State["alerts"];
  config?: Config;
  supportEnabled: boolean;
};
export function makeShellSnapshot(state:{settings:Fields;user?:Person;access:string[];alerts:State["alerts"];config?:Config}):ShellSnapshot{
  const {settings,user,access,alerts,config}=state;
  return {
    settings:{logo:settings.logo||"",nav:settings.nav||"",shellConfig:settings.shellConfig||"",supportEmail:settings.supportEmail||"",maintenance:settings.maintenance||""},
    member:user?.id||null,avatar:user?.profile.avatar||"",admin:!!user&&access.length>0,owner:!!user&&access.includes("owner"),
    alerts:user?alerts:[],config:user?config:undefined,supportEnabled:supportEnabled(settings.supportConfig),
  };
}
