// Lightweight launch flag and shared support address, not the FAQ payload.
const fallback="destek@mangamoe.net";
export function supportEnabled(raw?:string):boolean {
 if(!raw)return true;
 try{return JSON.parse(raw)?.enabled!==false;}catch{return true;}
}
export function getSupportEmail(raw?:string):string {
 try {const value=JSON.parse(raw||"null")?.email;return typeof value==="string"&&/^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(value)?value:fallback;}
 catch{return fallback;}
}
