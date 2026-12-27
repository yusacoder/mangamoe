import type { Item, State, Panel } from "./model";
const stories = [
  [
    "kizil-yemin",
    "Kızıl Yemin",
    "Aksiyon, Fantastik, Tarihî",
    "Sürgünden dönen bir samuray, yıllar önce verdiği yemini tutmak için sisler içindeki dağ tapınağına doğru yola çıkar. Peşinde tek bir kuzgun vardır.",
    "Ustamın son sözü hâlâ kulağımdaydı. “Güneş kızardığında kılıcımı bana getir.”",
    "On yıldır bu anı bekliyordum. Ama tapınağın yerinde yalnızca bir mezar vardı.",
    "Kılıcı çektim. Yeminimi bozmak üzereydim ki…",
    "Kuzgun, ustamın sesiyle fısıldadı. “Bırak artık. İkimiz de eve dönelim.”",
  ],
  [
    "mavi-derinlik",
    "Mavi Derinlik",
    "Fantastik, Gizem",
    "Sular altında kalan bir şehrin son ışığını izleyen Mira, derinlerde unutulmuş bir ses duyar.",
    "Denizin dibinde geceleri bir pencere yanardı.",
    "O eve son dalışımda bütün odaları boş buldum.",
    "Sonra bir ışık yaklaştı. Annemin ninnisiyle aynı ritimde atıyordu.",
    "Avuçlarımı açtım. İlk kez bir evi yanımda taşıyabildim.",
  ],
  [
    "son-viraj",
    "Son Viraj",
    "Spor, Dram",
    "Günün son yarışında Ren, bitiş çizgisinden hemen önce rotasını değiştirir.",
    "Babamla hep hızlı olan kazanır diye yarışırdık.",
    "Yıllar sonra onun motoruyla ilk kez öne geçtim.",
    "Kulaklığımda eski bir kayıt çaldı. “Köprüde dur. Manzarayı kaçıracaksın.”",
    "O gün sonuncu oldum. Babamın her seferinde neden kaybettiğini şimdi anlıyorum.",
  ],
  [
    "mor-salkim",
    "Mor Salkım",
    "Gizem, Doğaüstü",
    "Kütüphanedeki her kitap bir anıyı saklar. Bir kelebek o anıları serbest bırakana kadar.",
    "İlk kelebek, büyükannemin adını unuttuğum gün geldi.",
    "Kanatlarında onun bahçesi vardı.",
    "Beni kütüphanenin kilitli odasına kadar götürdü.",
    "Defterimi açınca binlercesi uçtu. Hepsinin kanadında benim adım yazıyordu.",
  ],
  [
    "orman-nobeti",
    "Orman Nöbeti",
    "Macera, Fantastik",
    "Son şövalye, yüz yıldır kimsenin geçmediği bir sınırda nöbet tutar.",
    "Kral, son asker dönene kadar burada kalmamı emretti.",
    "Bahar geldi. Kılıçların arasından beyaz çiçekler çıktı.",
    "Her birinin bir askerin adını taşıdığını fark ettim.",
    "Son çiçek zırhımın içinden filizlendi. Nöbetim bitmişti.",
  ],
  [
    "nisan-treni",
    "Nisan Treni",
    "Romantik, Yaşamdan Kesit",
    "Her nisan aynı hemzemin geçitte karşılaşan iki yabancının konuşmak için sadece birkaç saniyesi vardır.",
    "İlk yıl bana el salladın.",
    "İkinci yıl yüzünü görmek için iki tren kaçırdım.",
    "Üçüncü yıl cesaretimi topladım. Bariyer kalkınca sana doğru yürüdüm.",
    "“Sen de mi?” dedik aynı anda. İkimizin de elinde iki bilet vardı.",
  ],
];
export function localState(): State {
  const items: Item[] = stories.map(([id, title, genres, description], i) => ({
    id,
    kind: "manga",
    data: {
      title,
      genres,
      description,
      cover: "/cover-" + i + ".webp",
      banner: i === 0 ? "/ronin.webp" : "/cover-" + i + ".webp",
      status: "Tamamlandı",
      format: "Manga",
      translation: "Türkçe özgün öykü",
      featured: i < 4 ? "Evet" : "",
      mobileX: i === 0 ? "62" : "50",
    },
  }));
  const chapters = items.map((x) => ({
    id: x.id + "-1",
    book: x.id,
    num: 1,
    title: "Tek bölüm",
    volume: "1",
  }));
  items.push({
    id: "okuma-rehberi",
    kind: "haber",
    publish_at: "2026-12-27T12:00:00Z",
    data: {
      title: "Manga Moe’da okuma modunu nasıl seçersin?",
      category: "Duyurular",
      cover: "/ronin.webp",
      description:
        "Dikey akıştan çift sayfaya, ekranına en uygun okuma düzenini bul.",
      body: "## Telefonda\nSayfaya bir kez dokunarak araçları gizleyebilirsin. Bir ayrıntıya bakmak için çift dokun. Uzun çizimler için ayarlardan **Webtoon** modunu seç.\n\n## Bilgisayarda\nÇift sayfa düzeninde sağdan sola okumayı deneyebilirsin. Ok tuşlarıyla sayfa değiştir. **F** ile tam ekrana geç.\n\n## Kaldığın yer\nÖzgün kısa öykülerde okuma konumun ve yer imlerin bu tarayıcıda saklanır. Site verilerini silersen bu kayıtlar da silinir.",
    },
  });
  return {
    items,
    chapters,
    settings: {},
    access: [],
    online: false,
    progress: [],
    shelf: {},
    alerts: [],
    people: [],
    actions: [],
  };
}
export function storyPages(id: string) {
  const i = stories.findIndex((x) => x[0] === id);
  return stories[i].slice(4).map((text, j) => ({
    text,
    src: j ? "/strip-" + i + "-" + j + ".webp" : "/cover-" + i + ".webp",
    width: 414,
    height: j ? 210 : 623,
  }));
}

// The original hand-written six demo fixtures are for explicit local QA only.
// A disconnected production or Vercel preview must never auto-publish them.
export function demosEnabled(env: Record<string, string | undefined>) {
  return (
    env.MOE_LOCAL_TEST_FIXTURES === "true" && !env.VERCEL && !env.VERCEL_ENV
  );
}
export function offlineState(env: Record<string, string | undefined>): State {
  if (demosEnabled(env)) return localState();
  return {
    items: [],
    chapters: [],
    settings: {},
    access: [],
    online: false,
    progress: [],
    shelf: {},
    alerts: [],
    people: [],
    actions: [],
  };
}
export function offlinePanels(
  env: Record<string, string | undefined>,
  book: string,
  chapter: string,
): Panel[] {
  if (!demosEnabled(env) || chapter !== book + "-1") return [];
  return stories.some(([id]) => id === book) ? storyPages(book) : [];
}
