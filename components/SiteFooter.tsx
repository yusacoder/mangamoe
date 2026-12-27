"use client";

import Link from "next/link";
import { ArrowUp, Mail } from "lucide-react";
import type { ReactNode } from "react";

type FootLink = [string,string];
const explore: FootLink[] = [
  ["Ana Sayfa","/"],["Tüm Mangalar","/mangalar"],["Manga","/mangalar?format=Manga"],
  ["Manhwa","/mangalar?format=Manhwa"],["Manhua","/mangalar?format=Manhua"],
  ["Popüler Mangalar","/populer"],["Yeni Bölümler","/yeni-bolumler"],["Haberler","/haberler"],["Çeviri Talepleri","/talepler"],["Ekibimiz","/ekip"]
];
const support: FootLink[] = [
  ["Yardım Merkezi","/yardim"],["Sıkça Sorulan Sorular","/sss"],["Hata Bildir","/iletisim#hata"],["İçerik Bildir","/iletisim#icerik"],["İletişim","/iletisim"],["Başvuru Merkezi","/basvuru"]
];
const legal: FootLink[] = [["Kullanım Koşulları","/kosullar"],["Gizlilik Politikası","/gizlilik"],["Çerez Politikası","/cerezler"],["Telif Hakkı Bildirimi","/telif"],["KVKK Aydınlatma Metni","/kvkk"]];
export default function SiteFooter({logo,signedIn,admin}:{logo:ReactNode;signedIn:boolean;admin:boolean}) {
  const account: FootLink[] = signedIn ? [
    ["Profilim","/profil"],["Favorilerim","/profil?sekme=favorites"],["Okuma Geçmişim","/gecmis"],["Okuma Listem","/profil?sekme=planned"],["Kütüphanem","/kutuphanem"],["Mağaza","/magaza"],["Liderlik Tablosu","/liderler"],...(admin?[["Yönetim Paneli","/yonetim"] as FootLink]:[])
  ] : [["Oturum Aç","/profil"],["Kayıt Ol","/profil?kayit=1"],["Kütüphanem","/kutuphanem"],["Okuma Geçmişim","/gecmis"],["Mağaza","/magaza"],["Liderlik Tablosu","/liderler"]];
  const columns = [{title:"Keşfet",links:explore},{title:"Hesabım",links:account},{title:"Destek",links:support},{title:"Yasal",links:legal}];
  return <footer className="moe-footer" aria-label="Alt bilgiler">
    <div className="moe-footer-grid">
      <div className="moe-footer-brand">
        {logo}
        <p>Manga, manhwa ve manhua keşfet. Serilerini takip et, okuma listeni oluştur ve yeni bölümleri Manga Moe&apos;da bul.</p>
        <Link prefetch={false} href="/hakkimizda">Manga Moe hakkında</Link>
      </div>
      {columns.map(({title,links})=><div className="moe-footer-column" key={title}>
        <h2>{title}</h2><ul>{links.map(([label,url])=><li key={url}><Link prefetch={false} href={url}>{label}</Link></li>)}</ul>
        {title==="Destek" && <a className="moe-footer-email" href="mailto:destek@mangamoe.net"><Mail size={15} aria-hidden="true"/>destek@mangamoe.net</a>}
      </div>)}
    </div>
    <div className="moe-footer-bottom">
      <span>© {new Date().getUTCFullYear()} Manga Moe. Tüm hakları saklıdır.</span>
      <button type="button" onClick={()=>window.scrollTo({top:0,behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth"})}><ArrowUp aria-hidden="true" size={16}/> Yukarı çık</button>
    </div>
  </footer>;
}
