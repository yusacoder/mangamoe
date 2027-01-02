import { versionBrandAsset } from "./branding";
export type Fields = Record<string, string>;
export type Chapter = {
  id: string;
  book: string;
  num: number;
  variant?:string;
  title: string;
  volume: string;
  created_at?: string;
};
export type Panel = {
  src: string;
  width: number;
  height: number;
  text?: string;
  discussion?: import("./reader-discussion").ReaderPageIdentity;
};
export type Item = {
  id: string;
  kind: string;
  data: Fields;
  author?: string;
  publish_at?: string | null;
  created_at?: string;
  views?: number;
  stars?: number;
  fans?: number;
};
export type Progress = {
  id: string;
  chapter: string;
  page: number;
  offset: number;
  time: number;
  marks: number[];
  seen: number[];
  seconds: number;
  readerType?: "panel";
  label?: string;
  nextLabel?: string | null;
  totalPages?: number;
  completed?: boolean;
  hidden?: boolean;
};
export type Person = {
  id: string;
  username: string;
  role: string;
  duties?: string[];
  team?: {roles?:string[];order?:number;featured?:boolean;hidden?:boolean;joinedAt?:string;projects?:string[]};
  profile: Fields;
  banned?: boolean;
  created_at?: string;
};
export type Activity = {
  id: string;
  kind: string;
  subject: string;
  body: string;
  created_at: string;
  member: string;
  reply?: string;
  pinned?: boolean;
  spoiler?: boolean;
  username?: string;
};
export const chapterOrder=(c:Chapter)=>{
 const value=c.variant||String(c.num)
 if(!/^\d+(?:\.\d+)?$/.test(value))return value==="prologue"?-1:10000001
 const [main,part]=value.split(".")
 return +main+Number(part||0)/100000
}
export type State = {
  externalReaders?:{name:string;links:{url:string,label:string}[]}[];
  algorithm?: import("./algorithm").AlgorithmResult;
  items: Item[];
  chapters: Chapter[];
  settings: Fields;
  user?: Person;
  access: string[];
  online: boolean;
  progress: Progress[];
  progressCutoff?: number;
  canModerate?: boolean;
  accountNotice?: string;
  shelf: Fields;
  alerts: { id: string; body: string; seen: boolean; created_at?:string; event?:string; details?:{image?:string;button?:string;link?:string;ends?:string;type?:string}; reply?:{avatar?:string;preview?:string;href?:string} }[];
  people: Person[];
  actions: Activity[];
  mal?: Fields[];
  profileStats?: {
    manga: number;
    chapters: number;
    completed: number;
    favorites: number;
    comments: number;
    reviews: number;
  };
  profileComments?: {
    id: string;
    chapter_id?: string;
    external_label?:string;
    chapter_label?:string;
    page_id?:string;
    page_position?:number;
    book?:string;
    root?:string;
    body: string;
    created_at: string;
    spoiler: boolean;
  }[];
  profileReviews?: {
    id: string;
    book: string;
    body: string | null;
    stars: number;
    created_at: string;
    updated_at: string;
  }[];
  trend?: Record<string, number[]>;
  config?: { url: string; key: string; google?: boolean; mal?: boolean };
};
export const sections = [
  "Öne Çıkanlar",
  "Kaldığın Yerden Devam Et",
  "Son Eklenen Bölümler",
  "Popüler Mangalar",
  "Şu Anda Trend",
  "Önerilen Mangalar",
  "Yeni Eklenen Mangalar",
  "Devam Eden Seriler",
  "Tamamlanan Seriler",
  "Editörün Seçimleri",
  "Son Haberler",
  "En Yüksek Puanlı Mangalar",
  "Manhwa",
  "Manhua",
];
export const shelves = [
  "Okuyorum",
  "Okuyacağım",
  "Tamamladım",
  "Yarıda Bıraktım",
  "Beklemeye Aldım",
  "Favorilerim",
];
export const categories = [
  "Manga Haberleri", "Manhwa Haberleri", "Manga Moe Güncellemeleri",
  "Anime Haberleri",
  "Yeni Seriler",
  "Yeni Bölümler",
  "Duyurular",
  "Etkinlikler",
  "Sektör Haberleri",
];
export const info: Fields = {
  hakkimizda: "Hakkımızda",
  iletisim: "İletişim",
  ekip: "Ekibimiz",
  basvuru: "Başvuru Merkezi",
  haberler: "Haberler",
  gizlilik: "Gizlilik Politikası",
  kosullar: "Kullanım Koşulları",
  kvkk: "KVKK Aydınlatma Metni",
  telif: "Telif Hakkı ve İçerik Kaldırma",
};
export const routes: Fields = {
  "": "Ana Sayfa",
  mangalar: "Mangalar",
  turler: "Türler",
  populer: "Popüler",
  kutuphanem: "Kütüphanem",
  gecmis: "Okuma Geçmişim",
  profil: "Profilim",
  bildirimler: "Bildirimler",
  yonetim: "Yönetim Paneli",
  talepler: "Manga Talep Merkezi",
  magaza: "Mağaza",
  liderler: "Liderlik Tablosu",
  yardim: "Yardım Merkezi",
  sss: "Sıkça Sorulan Sorular",
  cerezler: "Çerez Politikası",
  "yeni-bolumler": "Yeni Bölümler",
  ...info,
};
export const permissions = [
  "manga",
  "haber",
  "bolum",
  "gorunum",
  "moderasyon",
  "basvuru",
  "magaza",
  "bildirim",
  "kayit",
];
export const split = (s = "") =>
  s
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);
export const fold = (s: string) =>
  s
    .toLocaleLowerCase("tr")
    .replaceAll("ı", "i")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
export const link = (x: Item) =>
  "/" + (x.kind === "haber" ? "haberler" : "manga") + "/" + x.id;
export const read = (id: string, chapter: string) =>
  "/oku/" + id + "/" + chapter;
export function safeUrl(s?: string) {
  return s && /^https:\/\/[^\s]+$/i.test(s) ? s : undefined;
}
export function art(s?: string) {
  return versionBrandAsset(s?.startsWith("/") && !s.startsWith("//")
    ? s
    : safeUrl(s) || "/moe-logo.svg");
}
export function canPublish(state: string, date: string) {
  return state === "Yayında"
    ? new Date().toISOString()
    : state === "Zamanlı"
      ? new Date(date).toISOString()
      : null;
}

export function localDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.valueOf())
    ? ""
    : new Date(date.valueOf() - date.getTimezoneOffset() * 60000)
        .toISOString()
        .slice(0, 16);
}
