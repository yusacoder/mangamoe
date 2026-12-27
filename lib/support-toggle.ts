// Lightweight launcher flag; avoid importing FAQ, validation schemas or chat
// implementation into the initial site bundle.
export function supportEnabled(raw?:string):boolean {
 if(!raw)return true;
 try{return JSON.parse(raw)?.enabled!==false;}catch{return true;}
}
