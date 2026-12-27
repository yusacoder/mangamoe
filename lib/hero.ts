/** Shared serialized configuration used by the owner editor and homepage. */
export type HeroSlide = {
  id: string;
  title: string;
  description: string;
  book: string;
  desktop: string;
  mobile: string;
  desktopX: number;
  desktopY: number;
  mobileX: number;
  mobileY: number;
  duration: number;
  enabled: boolean;
  order: number;
};

export function validHeroImage(value: string): boolean {
  if (!value) return true;
  if (value.length > 3000 || /[\\\s\u0000-\u001f]/.test(value)) return false;
  if (value.startsWith("/") && !value.startsWith("//")) return true;
  try {
    const u = new URL(value);
    return u.protocol === "https:" && !!u.hostname && !u.username && !u.password;
  } catch {
    return false;
  }
}

export function normalizeHeroSlides(value: unknown): HeroSlide[] | null {
  if (!Array.isArray(value) || value.length > 20) return null;
  const ids = new Set<string>();
  const list: HeroSlide[] = [];
  for (const raw of value) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const v = raw as Record<string, unknown>;
    const strings = ["id","title","description","book","desktop","mobile"] as const;
    if (strings.some((key) => typeof v[key] !== "string")) return null;
    const {id,title,description,book,desktop,mobile} = Object.fromEntries(
      strings.map(key=>[key,(v[key] as string).trim()]),
    ) as Pick<HeroSlide,typeof strings[number]>;
    if (!/^[a-zA-Z0-9_-]{1,80}$/.test(id) || ids.has(id) ||
        title.length > 160 || description.length > 1200 ||
        (book && !/^[a-z0-9-]{1,100}$/.test(book)) ||
        !validHeroImage(desktop) || !validHeroImage(mobile) ||
        (!book && (!title || !(desktop || mobile)))) return null;
    const nums = ["desktopX","desktopY","mobileX","mobileY","duration","order"] as const;
    if (nums.some(key=>typeof v[key]!=="number" || !Number.isFinite(v[key]))) return null;
    const {desktopX,desktopY,mobileX,mobileY,duration,order}=v as Pick<HeroSlide,typeof nums[number]>;
    if ([desktopX,desktopY,mobileX,mobileY].some(n=>n<0||n>100) ||
        duration<3||duration>30||!Number.isInteger(order)||order<0||order>9999 ||
        typeof v.enabled!=="boolean") return null;
    ids.add(id);
    list.push({id,title,description,book,desktop,mobile,desktopX,desktopY,mobileX,mobileY,duration,order,enabled:v.enabled});
  }
  return list.sort((a,b)=>a.order-b.order);
}

export function parseHeroSlides(value?: string): HeroSlide[] | null {
  if (!value) return null;
  try { return normalizeHeroSlides(JSON.parse(value)); } catch { return null; }
}
