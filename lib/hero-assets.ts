// Full resolution, losslessly optimized copies of the current slider art.
// Match by exact URL, never by book: changing an image in the editor takes effect immediately.
const localHero: Record<string, string> = {
  "https://dw9to29mmj727.cloudfront.net/promo/2016/6128-580_SJMangaHeaders_ChainsawMan_2000x800_wm.jpg": "/hero/chainsaw-man-7348ebcf62.jpg",
  "https://chainsawman.dog/assets/portal/img/top/visual/visual2.webp": "/hero/chainsaw-man-m-c2fd6ebb29.webp",
  "https://dw9to29mmj727.cloudfront.net/promo/2016/5265-SeriesHeaders_OP_2000x800_wm.jpg": "/hero/one-piece-cdc6bead59.jpg",
  "https://dw9to29mmj727.cloudfront.net/promo/2016/6087-632_SJ_SpyFamily_2000x800_jpg_jpeg_wm": "/hero/spy-x-family-9c2d5c1d45.jpg",
  "https://image.tmdb.org/t/p/original/7NAvPYPAu7MeHwP8E9sn81PqsRh.jpg": "/hero/spy-x-family-m-2d74c62bab.jpg",
  "https://static.animecorner.me/2024/11/1730560893-60394b8578aa03f9c7687e1c86b4bc42.jpg": "/hero/blue-lock-25530f1d77.jpg",
  "https://quiz.wearemitu.com/crunchyroll/result-3.webp": "/hero/blue-lock-m-261dac742f.webp",
  "https://dw9to29mmj727.cloudfront.net/promo/2016/6274-Header_Frieren_2000x800.jpg": "/hero/sousou-no-frieren-a20e12e51e.jpg",
  "https://images.animageplus.jp/articles/55000/55749/wysiwyg/64263554e2bd6a29905337623f887f45.jpg": "/hero/sousou-no-frieren-m-59a43b2b0a.jpg"
};

export function heroAsset(url: string) {
  return Object.hasOwn(localHero, url) ? localHero[url] : url;
}
