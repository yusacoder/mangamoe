import Link from "next/link";
import { Mail, BookOpen, ChevronRight } from "lucide-react";
import type { Fields } from "@/lib/model";

import {parseShellConfig} from "@/lib/shell";
import {supportEnabled} from "@/lib/support-toggle";
export const informationPages=["hakkimizda","iletisim","gizlilik","kvkk","kosullar","telif","yardim","sss","cerezler"];
const faq=[
  ["Nasıl manga okuyabilirim?","Mangalar kataloğundan bir seri ve yayımlanmış bir bölüm seç. Okuyucudaki okuma yönü ve görüntüleme tercihlerini mevcut bölümün özelliklerine göre değiştirebilirsin."],
  ["Nasıl hesap oluşturabilirim?","Profilim üzerinden Kayıt Ol seçeneğini kullan. Manga Moe'da şifre sıfırlama özelliği bulunmadığından şifreni güvenli bir yerde sakla."],
  ["Google ile giriş veya MAL bağlantısı çalışmıyorsa ne yapmalıyım?","Giriş ve profil ekranlarında yalnızca yapılandırılmış özellikler kullanılabilir. Bir bağlantı hatasıyla karşılaşırsan hata metnini paylaşarak destek iste; şifreni veya erişim anahtarlarını gönderme."],
  ["Okuma geçmişim nasıl saklanır?","Misafir okuma konumu ve kitaplık tercihleri bu tarayıcıda saklanır. Oturum açtığında hesabına ait okuma kayıtlarına erişebilirsin."],
  ["Görseller yüklenmiyorsa ne yapmalıyım?","Bağlantını kontrol et, bölümü yeniden aç ve sorunun devam etmesi hâlinde bölüm adresini ve hata açıklamasını destek ekibine ilet."],
  ["Bir içerik veya yorum nasıl bildirilir?","İçerikteki bildirim seçeneği varsa kullan. Diğer durumlarda ihlal türünü ve ilgili sayfanın bağlantısını destek adresine gönder."]
] as const;
export default function SiteInformation({page,settings}:{page:string;settings:Fields}) {
  const email=parseShellConfig(settings.shellConfig,settings).supportEmail;
  const mail=(subject:string)=>"mailto:"+email+"?subject="+encodeURIComponent(subject);
  const saved=settings[page];
  const custom=page!=="iletisim"&&page!=="yardim"&&page!=="sss"&&page!=="cerezler"&&saved;
  return <article className="moe-information">
    {custom?<p>{saved}</p>:page==="hakkimizda"?<p>Manga Moe, manga, manhwa ve manhua serilerini keşfedebileceğin, okuma geçmişini ve favorilerini takip edebileceğin bir Türkçe okuma platformudur. İlk seçkideki kısa öyküler ve çizimler yapay zekâ desteğiyle hazırlandı.</p>:null}
    {page==="yardim"&&<>
      <p id="moe-destek">Okuma, hesap ve içeriklerle ilgili yardım seçeneklerini burada bulabilirsin. {supportEnabled(settings.supportConfig)?"MOE Destek düğmesinden kategorilere ayrılmış hazır cevaplara ulaşabilirsin.":""}</p>
      <div className="moe-help-links">
        {[["Mangaları keşfet","/mangalar"],["Sıkça Sorulan Sorular","/sss"],["Hesabım","/profil"],["Okuma geçmişim","/gecmis"],["İletişim ve bildirimler","/iletisim"]].map(([title,url])=><Link key={url} prefetch={false} href={url}><BookOpen size={18} aria-hidden="true"/><b>{title}</b><ChevronRight size={18} aria-hidden="true"/></Link>)}
      </div>
    </>}
    {page==="sss"&&<>{faq.map(([question,answer])=><details key={question}><summary>{question}</summary><p>{answer}</p></details>)}</>}
    {page==="iletisim"&&<>
      <p>Manga Moe hakkında soruların, teknik sorunların veya içerik bildirimlerin için destek ekibimize e-posta ile ulaşabilirsin.</p>
      <section id="hata"><h2>Hata Bildir</h2><p>İlgili sayfanın adresini, cihazını, tarayıcını ve sorunu yeniden oluşturmak için izlediğin adımları belirt. Şifre veya özel oturum bilgisi paylaşma.</p><a className="btn" href={mail("Manga Moe — Hata bildirimi")}><Mail size={17}/>Hata bildirimi gönder</a></section>
      <section id="icerik"><h2>İçerik Bildir</h2><p>İçeriğin bağlantısını, bildirim gerekçeni ve varsa destekleyici bilgileri paylaş. Telif hakkı talepleri için <Link prefetch={false} href="/telif">Telif Hakkı Bildirimi</Link> sayfasına da bakabilirsin.</p><a className="btn" href={mail("Manga Moe — İçerik bildirimi")}><Mail size={17}/>İçerik bildirimi gönder</a></section>
    </>}
    {page==="gizlilik"&&<>
      {!custom&&<p>Hesap, profil, favoriler, okuma geçmişi ve yorum gibi özelliklerin çalışması için bu özelliklere sağladığın bilgiler işlenir. Misafir okuma konumu ve kitaplık tercihleri bu tarayıcıda saklanabilir. Sunucu tarafındaki hesap oturumu Supabase Auth üzerinden yönetilir.</p>}
      <p>İçerik sıralaması için bölüm açma, görülen sayfa sayısı, aktif okuma süresi, tamamlanma, ziyaretler, favoriler ve değerlendirmeler toplulaştırılır. Oturum açan okuyucuların hesap kimliğinden, misafirlerin ise IP adresinden günlük olarak türetilen anahtarlı özet kullanılır; bu sistem ayrıca ham IP adresi kaydetmez. Misafir sayıları kesin kişi sayısı değil, yaklaşık okuyucu-gün değerleridir. Ham etkileşim kayıtları 35 günlük dönemle sınırlandırılır ve yeni kabul edilen etkileşim olduğunda periyodik olarak temizlenir. Hesap geçmişi, favoriler ve değerlendirmeler kişisel önerilerde kullanılabilir. Bilgilerinle ilgili sorular ve talepler için destek adresine başvurabilirsin.</p>
      <h2>Sosyal okuma ve etkileşimler</h2>
      <p>Canlı okuyucu görünürlüğü başlangıçta kapalıdır. Açmayı seçersen hesap kimliğin, o anki manga ve izin verdiğin bölüm bilgisi kısa süreli (90 saniyelik yenilenen etkinlik kaydı) olarak işlenir. Başka okuyucular yalnızca izin verdiğin görünürlüğe uygun bilgileri görebilir. Gizli okuma veya görünürlüğü kapatma etkinlik kaydının gösterilmesini durdurur; bu, kendi özel okuma geçmişini silmez.</p>
      <p>El sallama, tanışma isteği, yanıt, engelleme, sessize alma ve gizlilik tercihleri hesap bazında saklanır; karşılıklı takip ve izinler sunucuda denetlenir. Yanıtlanmamış tanışma istekleri yedi gün sonra sona erer. Şikâyetler ve uygulanan kısıtlamalar güvenlik ve moderasyon amacıyla kaydedilir; şikâyet edenin kimliği paylaşılmaz. Tanışma isteğini kabul etmek iletişim bilgisi paylaşmaz; Instagram/Discord bilgilerini başkasına gönderen bir özellik şu anda etkin değildir. Tercihlerini <Link prefetch={false} href="/profil?sekme=social">Gizlilik ve Etkileşim</Link> bölümünden değiştirebilirsin.</p>
      <p>MOE Destek hazır soru-cevap merkezidir; mesaj yazma veya sohbet geçmişi oluşturma alanı yoktur. Yardım merkezi soru seçimlerini veya önceki sohbet verilerini kaydetmez.</p>
      <Link prefetch={false} href="/cerezler">Çerez ve tarayıcı verileri hakkında bilgi</Link>
    </>}
    {page==="kvkk"&&!custom&&<p>Veri sorumlusunun kimliği ve ayrıntılı aydınlatma bilgileri henüz bu sayfada yayımlanmış değildir. Gizlilik ve kişisel veri taleplerini destek adresine iletebilirsin.</p>}
    {page==="kosullar"&&!custom&&<p>Platformu yalnızca izin verilen amaçlar için kullan. Başka kişilerin özel bilgilerini paylaşma; yorumlarında saygılı ol ve spoiler içeren kısımları belirt. Üçüncü taraf içeriklerin haklarına ve kullanım şartlarına uy.</p>}
    {page==="telif"&&!custom&&<p>Hak sahibi veya yetkili temsilciysen kaldırma talebinde eser adını, ilgili Manga Moe sayfasının bağlantısını, hak sahipliğini gösteren bilgileri ve iletişim adresini belirt. Talebi destek adresine gönderebilirsin.</p>}
    {page==="cerezler"&&<>
      <p>Manga Moe, hesap oturumunu sürdürebilmek için gerekli oturum çerezlerini kullanır. Okuma konumu, kitaplık ve görünüm tercihleri tarayıcı depolamasında tutulabilir. Bu bilgiler çerezler ve yerel depolama aracılığıyla ilgili işlevlerin çalışmasını sağlar.</p>
      <p>Tarayıcının site ayarlarından çerezleri ve yerel depolama verilerini silebilirsin. Bu işlem oturumunun kapanmasına ve tarayıcıya özel okuma tercihlerinin kaybolmasına neden olabilir.</p>
    </>}
    <div className="moe-information-contact"><Mail aria-hidden="true" size={20}/><div><strong>MOE Destek</strong><a href={"mailto:"+email}>{email}</a></div></div>
  </article>;
}
