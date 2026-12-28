"use client";
import Link from "next/link";
import {useLayoutEffect} from "react";
import {useGlobalActions} from "./GlobalProviders";
import type {ShellSnapshot} from "@/lib/shell-state";
export default function PublicMaintenance({snapshot}:{snapshot:ShellSnapshot}){
  const {publish}=useGlobalActions();
  useLayoutEffect(()=>publish(snapshot,[]),[publish,snapshot]);
  return <main className="wrap"><h1>Bakım sürüyor</h1><Link prefetch={false} href="/profil">Oturum aç</Link></main>;
}
