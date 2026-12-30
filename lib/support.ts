import { z } from "zod";

export const supportEmail = "destek@mangamoe.net";
export const supportIntro = "Manga Moe hakkında merak ettiğin konulara hızlıca ulaşmak için aşağıdaki kategorilerden birini seç.";
export const iconNames = ["book","account","profile","reading","mal","comment","tools","shield","info","star","heart","mail"] as const;
export const supportEmailSchema=z.email().max(120).refine(v=>v.toLowerCase().endsWith("@mangamoe.net"));
const emailSchema=supportEmailSchema;
export const safeSupportLink=(href:string)=>href.length<=200&&(/^\/[a-zA-Z0-9/_-]*(#[a-zA-Z0-9_-]+)?$/.test(href)&&!href.includes("//")||href.startsWith("mailto:")&&emailSchema.safeParse(href.slice(7)).success);
const id=z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/);
const question=z.object({id,question:z.string().trim().min(3).max(180),answer:z.string().trim().min(3).max(1500),link:z.string().max(200).refine(safeSupportLink).optional()});
const category=z.object({id,name:z.string().trim().min(2).max(70),icon:z.enum(iconNames),questions:z.array(question).max(60)});
export const supportSchema=z.object({version:z.literal(2),enabled:z.boolean(),email:emailSchema,categories:z.array(category).max(30)}).superRefine((config,ctx)=>{
 const cats=new Set<string>(),questions=new Set<string>();
 let total=0;
 for(const c of config.categories){
  if(cats.has(c.id))ctx.addIssue({code:"custom",message:"Kategori kimliği tekrarlanamaz."});
  cats.add(c.id);
  for(const q of c.questions){total++;if(questions.has(q.id))ctx.addIssue({code:"custom",message:"Soru kimliği tekrarlanamaz."});questions.add(q.id);}
 }
 if(total>200)ctx.addIssue({code:"custom",message:"En fazla 200 soru eklenebilir."});
});
export type SupportConfig=z.infer<typeof supportSchema>;
export type SupportCategory=SupportConfig["categories"][number];
export type SupportQuestion=SupportCategory["questions"][number];
export type Availability={online:boolean;google:boolean;mal:boolean};
const faq=(id:string,question:string,answer:string,link?:string)=>({id,question,answer,...(link?{link}:{})});
const cat=(id:string,name:string,icon:SupportCategory["icon"],questions:SupportQuestion[])=>({id,name,icon,questions});
const mail="mailto:"+supportEmail;
export const defaultSupport:SupportConfig={version:2,enabled:true,email:supportEmail,categories:[
 cat("about","Manga Moe Hakkında","book",[
  faq("about-what","Manga Moe nedir?","Manga Moe, Türkçe manga, manhwa ve manhua okuyabileceğin, sevdiğin serileri takip edebileceğin ve yayımlanan bölümler hakkında değerlendirme yapabileceğin bir platformdur.","/hakkimizda"),
  faq("about-use","Manga Moe nasıl kullanılır?","Mangalar bölümünden ilgini çeken seriyi bul, detay sayfasını aç ve yayımlanmış bölümlerden birini seç. Oturum açarak kitaplığını, okuma geçmişini ve yorumlarını yönetebilirsin.","/mangalar"),
  faq("about-format","Manga, manhwa ve manhua arasındaki fark nedir?","Manga çoğunlukla Japonya, manhwa Güney Kore, manhua ise Çin kökenli çizgi romanları ifade eder. Japon mangası sıklıkla sağdan sola, modern Kore webtoonları ise dikey kaydırmayla okunur; her eser için biçim farklı olabilir.","/mangalar"),
  faq("about-price","Manga Moe ücretli mi?","Manga Moe'da mevcut manga okuma ve hesap oluşturma akışında ödeme adımı bulunmuyor. Yayımlanmış içerikleri site kuralları ve erişim koşulları çerçevesinde keşfedebilirsin.","/kosullar"),
  faq("about-new","Yeni bölümleri nereden takip edebilirim?","Yeni Bölümler sayfasında en son yayımlanan bölümleri bulabilirsin. Ayrıca seri detayındaki bölüm listesini kontrol edebilirsin.","/yeni-bolumler"),
  faq("about-news","Haberler bölümüne nasıl ulaşabilirim?","Ana menüdeki Haberler bağlantısını aç. Manga Moe haberleri ve duyuruları burada yayımlanır.","/haberler"),
 ]),
 cat("membership","Hesap ve Üyelik","account",[
  faq("register","Nasıl kayıt olabilirim?","Profil sayfasını açıp Kayıt Ol seçeneğine geç. Kullanıcı adı, e-posta adresi ve şifreni gir. Şifre sıfırlama özelliği bulunmadığından şifreni güvenli bir yerde sakla.","/profil"),
  faq("login","Nasıl oturum açabilirim?","Profil ekranında oturum açma formuna e-posta ve şifreni gir. Giriş tamamlandığında profilinden kitaplığını ve diğer hesap özelliklerini yönetebilirsin.","/profil"),
  faq("google","Google ile nasıl giriş yapabilirim?","Google girişinin etkin olduğu ortamda Profil sayfasındaki Google ile Oturum Aç seçeneğini kullanabilirsin.","/profil"),
  faq("password","Şifremi unuttum, ne yapmalıyım?","Manga Moe'da otomatik şifre sıfırlama özelliği bulunmamaktadır. Destek ekibine ulaşabilirsin, ancak hesabının kurtarılacağı garanti edilmez. Şifreni veya doğrulama kodunu kimseyle paylaşma.",mail),
  faq("username","Kullanıcı adımı nasıl değiştirebilirim?","Profilindeki Profili düzenle bölümünde küçük harf, rakam ve alt çizgiden oluşan yeni kullanıcı adını kaydedebilirsin. 24 saatte bir değişiklik yapılabilir; önceki profil bağlantın korunur. Kurucu kullanıcı adı değiştirilemez.",mail),
  faq("logout","Hesabımdan nasıl çıkış yapabilirim?","Profilindeki hesap ve güvenlik seçeneklerini açıp Çıkış Yap düğmesini kullan.","/profil"),
  faq("account-trouble","Hesabımla ilgili bir sorun yaşıyorum.","E-posta adresinin doğru yazıldığını, bağlantını ve hata mesajını kontrol et. Sorun çözülemiyorsa destek ekibine yaz. Şifreni, doğrulama kodunu veya oturum anahtarını paylaşma.",mail),
 ]),
 cat("profile","Profil ve Kişiselleştirme","profile",[
  faq("avatar","Profil fotoğrafımı nasıl değiştirebilirim?","Oturum aç, Profilim bölümündeki profili düzenleme seçeneğini aç ve cihazından bir görsel seç. Önizlemeyi kontrol edip kaydet.","/profil"),
  faq("banner","Banner nasıl yüklenir?","Profil düzenleme alanındaki banner yükleme seçeneğinden cihazındaki uygun bir görseli seç, önizlemeyi ayarla ve kaydet.","/profil"),
  faq("avatar-position","Profil fotoğrafımı nasıl konumlandırabilirim?","Profil düzenleyicisindeki görsel önizlemesinde sürükleme, yön ve yakınlaştırma kontrollerini kullan. Sonuçtan memnun olduğunda kaydet; düzenleme sırasında mevcut profil görseli korunur.","/profil"),
  faq("banner-size","Banner boyutunu nasıl ayarlayabilirim?","Banner editöründe görseli önizleme çerçevesine göre konumlandır ve yakınlaştır. Geniş ve yüksek çözünürlüklü özgün görsel kullanman önerilir; düşük çözünürlüklü bir dosya büyütüldüğünde ayrıntı kazanmaz.","/profil"),
  faq("image-upload","Profil görselim neden yüklenmiyor?","Dosya türünün desteklendiğini, dosyanın hasarsız olduğunu ve internet bağlantını kontrol et. Farklı uygun bir görsel deneyebilir, hata devam ederse destek ekibine ulaşabilirsin.",mail),
  faq("favorites","Favorilerime nasıl ulaşabilirim?","Oturum açıp kitaplığını aç ve Favorilerim durumunu seç. Manga kartı veya detay sayfasındaki kitaplık seçenekleriyle favori durumunu değiştirebilirsin.","/kutuphanem"),
  faq("history","Okuma geçmişimi nereden görebilirim?","Oturum açtıktan sonra Okuma Geçmişim sayfasına git. Kaydedilmiş bölümlerinden kaldığın yerden devam edebilirsin.","/gecmis"),
 ]),
 cat("reading","Manga Okuma","reading",[
  faq("read","Nasıl manga okuyabilirim?","Mangalar sayfasından bir serinin ayrıntılarını aç ve yayımlanmış bölümünü seç. Üyelere özel okuma etkinse önce giriş yapman gerekir.","/mangalar"),
  faq("next-chapter","Sonraki bölüme nasıl geçebilirim?","Okuyucu alanındaki Sonraki Bölüm düğmesi, varsa bir sonraki yayımlanmış bölümü açar. Alternatif olarak seri detayındaki bölüm listesinden bölüm seçebilirsin.","/mangalar"),
  faq("reading-direction","Okuma yönünü nasıl değiştirebilirim?","Okuyucunun ayarlar düğmesini aç. Sunulan okuma biçimi ve yön seçeneklerinden tercih ettiğini seç; ayarlar kullandığın tarayıcıda uygulanır.","/mangalar"),
  faq("resume","Kaldığım yerden nasıl devam edebilirim?","Oturum açıp Okuma Geçmişim veya ana sayfadaki Kaldığın Yerden Devam Et bölümünü kullan. Daha önce kaydedilmiş bölüm ve ilerleme ile okumaya devam edebilirsin.","/gecmis"),
  faq("panels","Manga görselleri neden açılmıyor?","İnternet bağlantını kontrol et, sayfayı yenile ve bölümün hâlâ yayımlanmış olduğunu doğrula. Sorun sürüyorsa bölüm bağlantısını ve hata açıklamasını destek ekibine gönder.",mail),
  faq("missing-chapters","Bölümler neden eksik?","Serinin yalnızca Manga Moe'da yayımlanmış bölümleri okunabilir. Orijinal eserin toplam bölüm sayısı, sitedeki Türkçe bölüm sayısından fazla olabilir.","/mangalar"),
  faq("release","Yeni bölüm ne zaman yayınlanacak?","Her seri için kesin yayın tarihi garanti edilmez. Yayımlanan bölümleri ve duyuruları Yeni Bölümler ile Haberler sayfalarından takip edebilirsin.","/yeni-bolumler"),
 ]),
 cat("mal","MyAnimeList","mal",[
  faq("mal-what","MyAnimeList nedir?","MyAnimeList (MAL), anime ve manga bilgilerini, kullanıcı listelerini ve değerlendirmelerini tutan ayrı bir platformdur. Manga Moe'daki puanlar ve MAL puanları aynı şey değildir.","/profil"),
  faq("mal-connect","MAL hesabımı nasıl bağlayabilirim?","Profilimdeki MyAnimeList sekmesinden Hesabımı Bağla seçeneğini kullanıp MAL izin ekranına devam edebilirsin.","/profil"),
  faq("mal-failed","MAL bağlantısı neden başarısız oluyor?","MAL bağlantısı izin, süresi dolmuş oturum, dönüş adresi veya geçici servis sorunları nedeniyle tamamlanmayabilir. Profilindeki hata açıklamasını kontrol et ve gerekiyorsa yeniden oturum aç. Sorun sürerse destek ekibine yaz.","/profil"),
  faq("mal-unlink","MAL bağlantımı nasıl kaldırabilirim?","Profilindeki MyAnimeList sekmesinde bağlı bir liste varsa Bağlantıyı Kaldır seçeneği bulunur. Bu işlem Manga Moe'daki bağlantıyı kaldırır; MAL hesabını silmez.","/profil"),
  faq("mal-refresh","MAL bilgilerim nasıl güncellenir?","Bağlı bir MAL hesabın varsa MyAnimeList sekmesinde Listeyi Yenile seçeneğini kullanarak güncelleme işlemini yeniden başlatabilirsin.","/profil"),
 ]),
 cat("community","Yorumlar ve Değerlendirmeler","comment",[
  faq("comment","Nasıl yorum yapabilirim?","Oturum açıp yayımlanmış bir manga bölümünü aç ve bölüm yorumları alanına görüşünü yaz. Gönderdiğin yorumlara diğer kullanıcılar yanıt verebilir.","/mangalar"),
  faq("comment-delete","Yorumumu nasıl silebilirim?","Kendi yorumunun altında Sil seçeneğini kullan. Başka kullanıcıların yorumlarını silemezsin; gerektiğinde bildirebilirsin.","/mangalar"),
  faq("spoiler","Spoiler yorumu nasıl işaretleyebilirim?","Yorum yazarken veya düzenlerken Spoiler İçeriyor kutusunu işaretle. Okurlar spoiler metnini açmadıkları sürece içeriğini görmez.","/mangalar"),
  faq("rating","Manga nasıl puanlanır?","Manga detayındaki Manga Değerlendirmeleri alanında oturum açarak 1–5 yıldız ver ve görüşünü yaz. Her seri için kendi değerlendirmeni güncelleyebilir veya silebilirsin.","/mangalar"),
  faq("average","Ortalama yıldız puanı nasıl hesaplanır?","Manga Moe'daki ortalama, kullanıcıların görünür geçerli 1–5 yıldız değerlendirmelerinden hesaplanır ve bir ondalık basamakla gösterilir. Bu sayı MAL puanından ayrıdır.","/mangalar"),
  faq("report-comment","Uygunsuz yorumları nasıl bildirebilirim?","Oturum açıp ilgili yorumun altındaki Bildir seçeneğini kullan ve nedenini belirt. Yetkili moderatör bildirimi inceleyebilir.","/mangalar"),
 ]),
 cat("technical","Teknik Destek","tools",[
  faq("slow","Site neden yavaş açılıyor?","Bağlantı hızı, cihazın performansı, önbellek veya geçici servis sorunları yüklemeyi etkileyebilir. Sayfayı yenileyip başka bir bağlantıda dene; sorun sürüyorsa hangi sayfada olduğunu bildir.",mail),
  faq("load","Sayfa yüklenmiyorsa ne yapmalıyım?","İnternetini kontrol et, sayfayı yeniden aç ve tarayıcını güncelle. Sorunun yalnızca belirli sayfada mı olduğunu not edip destek ekibine iletebilirsin.",mail),
  faq("profile-upload","Profil görseli yüklenmiyorsa ne yapmalıyım?","Geçerli, desteklenen bir görsel dosyası seç. Bağlantıyı kontrol et ve tekrar dene. Hata devam ederse dosya türünü, yaklaşık boyutunu ve hata mesajını bildir; özel fotoğrafını göndermen gerekmez.",mail),
  faq("panel-open","Manga paneli açılmıyorsa ne yapmalıyım?","Bölümü yeniden aç, bağlantını ve varsa üyelik oturumunu kontrol et. Hata sürüyorsa bölümün sayfa bağlantısı ile açılmayan panel numarasını destek ekibine bildir.",mail),
  faq("google-error","Google girişinde hata alıyorum.","Google ile girişin etkin olup olmadığını Profil ekranından kontrol et. Sonra tarayıcını ve Google hesabının giriş durumunu kontrol edip tekrar dene. Hata devam ediyorsa destek ekibine yaz.",mail),
  faq("design","Bir tasarım hatası buldum.","Hatalı sayfanın adresini, cihaz ve ekran boyutunu, sorunun kısa açıklamasını destek ekibine gönder. Gerekirse kişisel bilgileri gizleyerek ekran görüntüsü ekle.",mail),
  faq("technical-report","Teknik sorun nasıl bildirilir?","İlgili sayfanın bağlantısını, hatanın ne zaman olduğunu, cihazını ve hata mesajını destek ekibine yaz. Şifre veya doğrulama kodu gönderme.","/iletisim"),
 ]),
 cat("contact","İletişim ve Güvenlik","shield",[
  faq("support","Destek ekibine nasıl ulaşabilirim?","Destek ekibine bu sayfanın altında gösterilen e-posta adresinden ulaşabilirsin. Şifre, oturum anahtarı veya doğrulama kodu gönderme.",mail),
  faq("content-report","İçerik şikayeti nasıl yapılır?","Uygunsuz bir yorum veya puanlama için Bildir düğmesini kullan. Başka içerik şikayetlerinde ilgili bağlantıyı ve talebinin gerekçesini destek ekibine ilet.","/iletisim"),
  faq("copyright","Telif hakkı bildirimi nasıl gönderilir?","Telif Hakkı ve İçerik Kaldırma sayfasındaki açıklamaları incele; ilgili eser, sayfa adresi ve hak sahipliği bilgilerini destek adresine gönder.","/telif"),
  faq("privacy","Gizlilik politikası nerede?","Gizlilik Politikası sayfasında Manga Moe'nun kişisel veri işleme ve saklama uygulamalarını inceleyebilirsin.","/gizlilik"),
  faq("security","Hesap güvenliğimi nasıl sağlayabilirim?","Güçlü ve benzersiz bir şifre kullan, şifreni kimseye verme, ortak cihazlarda çıkış yap ve hesabındaki güvenlik seçeneklerini kontrol et. Şüpheli durumları destek ekibine bildir.","/profil"),
 ]),
]};
export function parseSupport(raw?:string,centralEmail?:string):SupportConfig{
 const shared=supportEmailSchema.safeParse(centralEmail);
 try{
  const config=JSON.parse(raw||"null");
  const parsed=supportSchema.safeParse(config);
  if(parsed.success)return shared.success?{...parsed.data,email:shared.data}:parsed.data;
  // V1 is left untouched in the DB. Use the new curated catalog but keep the
  // existing active/passive setting; outdated free-text assistant FAQ is retired.
  if(config&&typeof config.enabled==="boolean")return {...defaultSupport,enabled:config.enabled,email:shared.success?shared.data:emailSchema.safeParse(config.email).success?config.email:supportEmail};
 }catch{/* default */}
 return shared.success?{...defaultSupport,email:shared.data}:defaultSupport;
}
export function resolveQuestion(question:SupportQuestion,config:SupportConfig,availability:Availability):SupportQuestion {
 const email="mailto:"+config.email;
 const link=question.link?.startsWith("mailto:")?email:question.link;
 let answer=question.answer.replaceAll(supportEmail,config.email);
 if(question.id==="google"||question.id==="google-error")answer=!availability.online||!availability.google?"Google ile giriş bu ortamda şu anda yapılandırılmış olarak görünmüyor. Normal e-posta ve şifre ile giriş seçeneğini kullanabilir veya destek ekibine ulaşabilirsin.":answer;
 if(["mal-connect","mal-failed","mal-refresh"].includes(question.id)&&(!availability.online||!availability.mal))answer="MyAnimeList hesabı bağlama işlemi bu ortamda henüz etkin görünmüyor. Manga kataloğunun çalışması, kişisel MAL hesabı bağlantısının etkin olduğu anlamına gelmez. Destek ekibine ulaşabilirsin.";
 return {...question,answer,...(link?{link}:{})};
}
