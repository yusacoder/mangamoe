/* eslint-disable @typescript-eslint/no-require-imports -- isolated Node test-server preload. */
// Local dummy database only. The underlying fixture blocks production Supabase.
require("./reading-discussion-db.cjs");
const baseFetch = global.fetch;
const origin = "https://abcdefghijklmnopqrst.supabase.co";
const iso = "2026-12-30T12:00:00.000Z";
const list = [
  {username: "qa_dorduncu", score: 3, avatar: "/icon-32.png"},
  {username: "qa_ikinci_en_uzun_kullaniciadi", score: 180, avatar: "/icon-192.png"},
  {username: "qa_birinci_en_uzun_kullanici", score: 250, avatar: "/icon-180.png"},
  {username: "qa_ucuncu", score: 14, avatar: ""},
  {username: "qa_gizli_uye", score: 999, avatar: "/icon-512.png", private: "Evet"},
  {username: "qa_sifir", score: 0},
  {username: "qa_yasakli", score: 1001, banned: true},
].map((entry, i) => ({
  id: String(i+1).repeat(8)+"-"+String(i+1).repeat(4)+"-4"+String(i+1).repeat(3)+"-8"+String(i+1).repeat(3)+"-"+String(i+1).repeat(12),
  username: entry.username,
  role: "Üye",
  duties: [],
  banned: !!entry.banned,
  created_at: iso,
  profile: {avatar: entry.avatar, private: entry.private},
  score: entry.score,
}));
const mode = process.env.MOE_QA_RANKING_MODE;
const scores = mode === "empty" ? [] :
  mode === "single" ? list.filter(x => x.username.startsWith("qa_birinci")) : list;
function answer(value, status=200) {
  return new Response(JSON.stringify(value),{status,headers:{"content-type":"application/json"}});
}
global.fetch = async(input,init) => {
  const req = new Request(input, init), url = new URL(req.url);
  if(url.origin === origin && url.pathname.endsWith("/ranking")) {
    return answer(scores.map(p=>({member:p.id,points:p.score})));
  }
  if(url.origin === origin && url.pathname.endsWith("/desk_access")) {
    const remaining = list.filter(person => {
      const username = url.searchParams.get("username"), id = url.searchParams.get("id");
      return (url.searchParams.get("banned") !== "eq.false" || !person.banned)
        && (!username || username === "eq." + person.username)
        && (!id || id === "eq." + person.id);
    }).map(({score, ...person}) => person);
    if((req.headers.get("accept")||"").includes("vnd.pgrst.object")) return answer(remaining[0]||null);
    return answer(remaining);
  }
  if(url.origin === origin && url.pathname.endsWith("/resolve_member_username")) {
    const data=await req.json().catch(()=>({}));
    const username=Object.values(data).find(x=>typeof x==="string" && list.some(p=>p.username===x));
    return answer(username||null);
  }
  return baseFetch(input,init);
};
