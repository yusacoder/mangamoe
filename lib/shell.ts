import type { Fields } from "./model";

export type ShellAudience = "all" | "guest" | "member" | "admin";
export type ShellLink = {
  id: string;
  label: string;
  href: string;
  enabled: boolean;
  audience: ShellAudience;
};
export type ShellColumn = {
  id: string;
  title: string;
  enabled: boolean;
  links: ShellLink[];
};
export type ShellSocial = {
  id: string;
  label: string;
  href: string;
  enabled: boolean;
  verified: boolean;
};
export type ShellConfig = {
  navbarLogo: string;
  footerLogo: string;
  brandDescription: string;
  supportEmail: string;
  navLinks: ShellLink[];
  footerColumns: ShellColumn[];
  socials: ShellSocial[];
};
const link = (
  id: string,
  label: string,
  href: string,
  audience: ShellAudience = "all",
): ShellLink => ({ id, label, href, enabled: true, audience });
const column = (
  id: string,
  title: string,
  links: ShellLink[],
): ShellColumn => ({ id, title, enabled: true, links });
// The hamburger and desktop navigation share this fallback list. An explicit
// configuration, including a disabled or audience-specific entry, takes precedence.
export const hamburgerShortcutPaths = ["talepler", "magaza", "liderler", "ekip", "basvuru"] as const;
export function unconfiguredHamburgerPaths(configured: readonly ShellLink[], admin: boolean): string[] {
  const reserved = new Set(configured.map(link => link.href));
  return [...hamburgerShortcutPaths, ...(admin ? ["yonetim"] : [])].filter(path => !reserved.has("/" + path));
}
const navDefaults = [
  link("home", "Ana Sayfa", "/"),
  link("catalog", "Mangalar", "/mangalar"),
  link("genres", "Türler", "/turler"),
  link("popular", "Popüler", "/populer"),
  link("news", "Haberler", "/haberler"),
];
export const defaultShellConfig: ShellConfig = {
  navbarLogo: "/moe-logo.svg",
  footerLogo: "/moe-logo.svg",
  brandDescription:
    "Manga, manhwa ve manhua keşfet. Serilerini takip et, okuma listeni oluştur ve yeni bölümleri Manga Moe’da bul.",
  supportEmail: "destek@mangamoe.net",
  navLinks: navDefaults,
  footerColumns: [
    column("explore", "Keşfet", [
      link("f-home", "Ana Sayfa", "/"),
      link("f-catalog", "Tüm Mangalar", "/mangalar"),
      link("f-manga", "Manga", "/mangalar?format=Manga"),
      link("f-manhwa", "Manhwa", "/mangalar?format=Manhwa"),
      link("f-manhua", "Manhua", "/mangalar?format=Manhua"),
      link("f-popular", "Popüler Mangalar", "/populer"),
      link("f-trend", "Trend Mangalar", "/populer?trend=1"),
      link("f-new", "Yeni Bölümler", "/yeni-bolumler"),
      link("f-news", "Haberler", "/haberler"),
      link("f-requests", "Çeviri Talepleri", "/talepler"),
      link("f-team", "Ekibimiz", "/ekip"),
    ]),
    column("account", "Hesabım", [
      link("f-account", "Profilim", "/profil", "member"),
      link("f-favorites", "Favorilerim", "/profil?sekme=favorites", "member"),
      link("f-history", "Okuma Geçmişim", "/gecmis"),
      link("f-planned", "Okuma Listem", "/profil?sekme=planned", "member"),
      link(
        "f-reviews",
        "Değerlendirmelerim",
        "/profil?sekme=reviews",
        "member",
      ),
      link("f-login", "Oturum Aç", "/profil", "guest"),
      link("f-signup", "Kayıt Ol", "/profil?kayit=1", "guest"),
      link("f-library", "Kütüphanem", "/kutuphanem"),
      link("f-store", "Mağaza", "/magaza"),
      link("f-ranking", "Liderlik Tablosu", "/liderler"),
      link("f-admin", "Yönetim Paneli", "/yonetim", "admin"),
    ]),
    column("support", "Destek", [
      link("f-help", "Yardım Merkezi", "/yardim"),
      link("f-moe-help", "MOE Destek", "/yardim#moe-destek"),
      link("f-faq", "Sıkça Sorulan Sorular", "/sss"),
      link("f-error", "Hata Bildir", "/iletisim#hata"),
      link("f-report", "İçerik Bildir", "/iletisim#icerik"),
      link("f-contact", "İletişim", "/iletisim"),
      link("f-apply", "Başvuru Merkezi", "/basvuru"),
    ]),
    column("legal", "Yasal", [
      link("f-terms", "Kullanım Koşulları", "/kosullar"),
      link("f-privacy", "Gizlilik Politikası", "/gizlilik"),
      link("f-cookies", "Çerez Politikası", "/cerezler"),
      link("f-copyright", "Telif Hakkı Bildirimi", "/telif"),
      link("f-kvkk", "KVKK Aydınlatma Metni", "/kvkk"),
    ]),
  ],
  socials: [],
};
const record = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v);
const text = (v: unknown, min: number, max: number): v is string =>
  typeof v === "string" &&
  v.trim().length >= min &&
  v.trim().length <= max &&
  !/[\u0000-\u001f\u007f]/.test(v);
const idOK = (v: unknown): v is string =>
  typeof v === "string" && /^[a-zA-Z0-9_-]{1,80}$/.test(v);
const bool = (v: unknown): v is boolean => typeof v === "boolean";
const uniqueIDs = (v: { id: string }[]) =>
  new Set(v.map((x) => x.id)).size === v.length;
const audiences = ["all", "guest", "member", "admin"];
export function validShellEmail(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length <= 100 &&
    /^[A-Za-z0-9](?:[A-Za-z0-9._+-]{0,62}[A-Za-z0-9])?@mangamoe\.net$/i.test(
      value,
    ) &&
    !value.includes("..")
  );
}
const cleanURL = (v: unknown): v is string =>
  typeof v === "string" &&
  v.length <= 2000 &&
  !/[\s\\%\u0000-\u001f\u007f]/.test(v);
export function validShellLogo(value: unknown): value is string {
  if (!cleanURL(value)) return false;
  if (value.startsWith("/") && !value.startsWith("//"))
    return (
      /^\/[A-Za-z0-9_./-]+\.(?:svg|png|webp|jpe?g|gif|avif)$/i.test(value) &&
      !value.includes("..")
    );
  try {
    const u = new URL(value);
    return (
      u.protocol === "https:" &&
      !u.username &&
      !u.password &&
      !!u.hostname &&
      (!u.port || u.port === "443")
    );
  } catch {
    return false;
  }
}
// Deliberately restrict navigation to currently implemented public/account routes.
const paths = new Set([
  "/",
  "/mangalar",
  "/turler",
  "/populer",
  "/haberler",
  "/yeni-bolumler",
  "/kutuphanem",
  "/gecmis",
  "/profil",
  "/bildirimler",
  "/yonetim",
  "/talepler",
  "/magaza",
  "/liderler",
  "/yardim",
  "/sss",
  "/cerezler",
  "/hakkimizda",
  "/iletisim",
  "/ekip",
  "/basvuru",
  "/gizlilik",
  "/kosullar",
  "/kvkk",
  "/telif",
]);
export function validShellHref(value: unknown): value is string {
  if (
    !cleanURL(value) ||
    !value.startsWith("/") ||
    value.startsWith("//") ||
    value.includes("..") ||
    value.length > 300
  )
    return false;
  const u = new URL(value, "https://mangamoe.net");
  if (u.origin !== "https://mangamoe.net") return false;
  const path = u.pathname;
  if (
    !paths.has(path) &&
    !/^\/(?:manga|haberler)\/[a-z0-9-]{1,100}$/.test(path) &&
    !/^\/profil\/[A-Za-z0-9_-]{3,30}$/.test(path)
  )
    return false;
  if (
    u.search &&
    !(
      (path === "/mangalar" &&
        /^\?format=(Manga|Manhwa|Manhua|Webtoon)$/.test(u.search)) ||
      (path === "/populer" && u.search === "?trend=1") ||
      (path === "/profil" &&
        /^\?(?:kayit=1|sekme=(?:favorites|planned|reviews))$/.test(u.search))
    )
  )
    return false;
  if (
    u.hash &&
    !(
      (path === "/iletisim" && ["#hata", "#icerik"].includes(u.hash)) ||
      (path === "/yardim" && u.hash === "#moe-destek")
    )
  )
    return false;
  return true;
}
const socialHosts = new Set([
  "instagram.com",
  "www.instagram.com",
  "tiktok.com",
  "www.tiktok.com",
  "youtube.com",
  "www.youtube.com",
  "x.com",
  "twitter.com",
  "www.twitter.com",
  "discord.gg",
  "discord.com",
  "www.facebook.com",
  "facebook.com",
  "twitch.tv",
  "www.twitch.tv",
  "bsky.app",
]);
export function validShellSocial(value: unknown): value is string {
  if (!cleanURL(value) || value.length > 500) return false;
  try {
    const u = new URL(value);
    return (
      u.protocol === "https:" &&
      !u.username &&
      !u.password &&
      (!u.port || u.port === "443") &&
      socialHosts.has(u.hostname.toLowerCase()) &&
      u.pathname.length > 1 &&
      !u.search &&
      !u.hash &&
      !/eternalproduction/i.test(u.pathname)
    );
  } catch {
    return false;
  }
}
function normalizeLinks(raw: unknown, max: number): ShellLink[] | null {
  if (!Array.isArray(raw) || raw.length > max) return null;
  const out: ShellLink[] = [];
  for (const v of raw) {
    if (
      !record(v) ||
      !idOK(v.id) ||
      !text(v.label, 1, 80) ||
      !validShellHref(v.href) ||
      !bool(v.enabled) ||
      typeof v.audience !== "string" ||
      !audiences.includes(v.audience)
    )
      return null;
    if (v.href === "/yonetim" && v.audience !== "admin") return null;
    out.push({
      id: v.id,
      label: v.label.trim(),
      href: v.href,
      enabled: v.enabled,
      audience: v.audience as ShellAudience,
    });
  }
  return uniqueIDs(out) ? out : null;
}
export function normalizeShellConfig(value: unknown): ShellConfig | null {
  if (
    !record(value) ||
    !validShellLogo(value.navbarLogo) ||
    !validShellLogo(value.footerLogo) ||
    !text(value.brandDescription, 5, 450) ||
    !validShellEmail(value.supportEmail) ||
    !Array.isArray(value.footerColumns) ||
    value.footerColumns.length > 6 ||
    !Array.isArray(value.socials) ||
    value.socials.length > 10
  )
    return null;
  const navLinks = normalizeLinks(value.navLinks, 12);
  if (!navLinks) return null;
  const footerColumns: ShellColumn[] = [];
  for (const v of value.footerColumns) {
    if (!record(v) || !idOK(v.id) || !text(v.title, 1, 60) || !bool(v.enabled))
      return null;
    const links = normalizeLinks(v.links, 16);
    if (!links) return null;
    footerColumns.push({
      id: v.id,
      title: v.title.trim(),
      enabled: v.enabled,
      links,
    });
  }
  if (!uniqueIDs(footerColumns)) return null;
  const socials: ShellSocial[] = [];
  for (const v of value.socials) {
    if (
      !record(v) ||
      !idOK(v.id) ||
      !text(v.label, 1, 60) ||
      !validShellSocial(v.href) ||
      !bool(v.enabled) ||
      !bool(v.verified) ||
      (v.enabled && !v.verified)
    )
      return null;
    socials.push({
      id: v.id,
      label: v.label.trim(),
      href: v.href,
      enabled: v.enabled,
      verified: v.verified,
    });
  }
  if (!uniqueIDs(socials)) return null;
  return {
    navbarLogo: value.navbarLogo,
    footerLogo: value.footerLogo,
    brandDescription: value.brandDescription.trim(),
    supportEmail: value.supportEmail.toLowerCase(),
    navLinks,
    footerColumns,
    socials,
  };
}
export function parseShellConfig(value?: string, legacy?: Fields): ShellConfig {
  if (value)
    try {
      const result = normalizeShellConfig(JSON.parse(value));
      if (result)
        return validShellEmail(legacy?.supportEmail)
          ? { ...result, supportEmail: legacy.supportEmail.toLowerCase() }
          : result;
    } catch {
      /* use safe defaults */
    }
  const fallback = structuredClone(defaultShellConfig);
  if (validShellEmail(legacy?.supportEmail))
    fallback.supportEmail = legacy.supportEmail.toLowerCase();
  if (validShellLogo(legacy?.logo)) {
    fallback.navbarLogo = legacy.logo;
    fallback.footerLogo = legacy.logo;
  }
  const old = (legacy?.nav || "")
    .split(",")
    .map((k) => k.trim())
    .filter(Boolean)
    .map((k) => navDefaults.find((v) => v.href === "/" + k))
    .filter((x): x is ShellLink => !!x);
  if (old.length)
    fallback.navLinks = [...new Map(old.map((v) => [v.id, v])).values()];
  return fallback;
}
export function visibleShellLinks(
  links: ShellLink[],
  signedIn: boolean,
  admin: boolean,
): ShellLink[] {
  return links.filter(
    (v) =>
      v.enabled &&
      (v.audience === "all" ||
        (v.audience === "guest" && !signedIn) ||
        (v.audience === "member" && signedIn) ||
        (v.audience === "admin" && signedIn && admin)),
  );
}
export function visibleShellSocials(socials: ShellSocial[]): ShellSocial[] {
  return socials.filter((v) => v.enabled && v.verified);
}
