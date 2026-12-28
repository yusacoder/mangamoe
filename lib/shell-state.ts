import type { Fields, Person, State } from "./model";
import { supportEnabled } from "./support-toggle";
export type ShellSearchItem = { id:string; kind:string; title:string; search:string; cover:string; href:string };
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
