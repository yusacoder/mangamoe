"use client";
import Link from "next/link";
import { Home, Compass, Library, History, UserRound, Shield } from "lucide-react";
const mobile=[["",Home,"Ana Sayfa"],["mangalar",Compass,"Keşfet"],["kutuphanem",Library,"Kütüphanem"],["gecmis",History,"Geçmiş"],["profil",UserRound,"Profilim"],["yonetim",Shield,"Yönetim"]] as const;
export default function MobileNavigation({page,admin}:{page:string;admin:boolean}){
  return <div className="dock" aria-label="Mobil gezinme">{mobile.slice(0,admin?6:5).map(([path,Icon,label])=><Link prefetch={false} aria-current={path===page?"page":undefined} className={path===page?"active":""} key={path} href={"/"+path}><Icon/>{label}</Link>)}</div>;
}
