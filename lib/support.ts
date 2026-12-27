import { z } from "zod";
export const supportEmail = "destek@mangamoe.net";
export const categoryNames = ["Hesap","Okuma","MAL","Yorumlar","Teknik","Gizlilik","İçerik","Diğer"] as const;
export const categorySchema = z.enum(categoryNames);
export type SupportCategory = (typeof categoryNames)[number];
const safePath=/^\/[a-zA-Z0-9/_-]*$/;
export const safeSupportLink = (link:string) => link === "mailto:"+supportEmail || (safePath.test(link) && !link.includes("//") && link.length<=200);
const link=z.string().max(200).refine(safeSupportLink);
export const supportSchema=z.object({
 enabled:z.boolean(),
 name:z.string().trim().min(2).max(40),
 intro:z.string().trim().min(10).max(450),
 questions:z.array(z.object({
  question:z.string().trim().min(3).max(180),
  answer:z.string().trim().min(3).max(1200),
  category:z.string().trim().min(2).max(50),
  link:link.optional(),
 })).max(40),
 links:z.array(z.object({label:z.string().trim().min(2).max(60),href:link})).max(12)
});
export type SupportConfig=z.infer<typeof supportSchema>;
export type Availability={online:boolean;google:boolean;mal:boolean};
const faq=(question:string,answer:string,category:string,link?:string)=>({question,answer,category,...(link?{link}:{})});
export const defaultSupport:SupportConfig={
 enabled:true,
 name:"MOE Destek",
 intro:"Merhaba! Ben MOE Destek. Manga Moe hakkında merak ettiğin konularda sana yardımcı olabilirim. Manga okumak, hesabını yönetmek veya teknik bir sorun bildirmek için aşağıdaki seçeneklerden birini seçebilirsin.",
 questions:[
  faq("Manga Moe nedir?","Manga Moe, Türkçe manga, manhwa ve manhua okuyabileceğin ve sevdiğin serileri takip edebileceğin bir okuma platformudur.","İçerik","/hakkimizda"),
  faq("Nasıl manga okuyabilirim?","Mangalar sayfasından bir seri seç, yayımlanmış bölümlerden birini aç. Okuyucu ayarlarında sayfalı veya dikey okuma düzenini tercih edebilirsin. Üyelere özel erişim etkinse giriş yapman gerekir.","Okuma","/mangalar"),
  faq("Nasıl hesap oluşturabilirim?","Profil sayfasını aç, Kayıt Ol seçeneğine dokun. Kullanıcı adı, e-posta ve şifreni gir. Manga Moe'da şifre sıfırlama bulunmadığından şifreni güvenli bir yerde sakla.","Hesap","/profil"),
  faq("Google ile nasıl giriş yapabilirim?","Google ile giriş seçeneği Profil sayfasında görünüyorsa kullanabilirsin.","Hesap","/profil"),
  faq("Şifremi unuttum, ne yapmalıyım?","Manga Moe'da otomatik şifre sıfırlama özelliği bulunmamaktadır. Destek ekibine ulaşabilirsin ancak hesabının kurtarılacağını garanti edemeyiz. Şifreni kimseyle paylaşma.","Hesap","mailto:"+supportEmail),
  faq("MAL hesabımı nasıl bağlarım?","Profil sayfasında MyAnimeList bağlantısı seçeneği varsa hesabını bağlamak için izin ekranını takip et. Hesabını siteye bağlamak, kişisel manga listeni içe aktarmanı sağlar.","MAL","/profil"),
  faq("Manga nasıl favorilere eklenir?","Oturum açtıktan sonra manga detayındaki veya kartındaki kitaplık simgesini kullanıp Favorilerim durumunu seç. Favorilerini kitaplığında bulabilirsin.","Okuma","/kutuphanem"),
  faq("Okuma geçmişim nerede?","Oturum aç ve Okuma Geçmişim sayfasına git. Kaydedilmiş ilerlemenden devam edebilirsin.","Okuma","/gecmis"),
  faq("Manga görselleri neden yüklenmiyor?","İnternet bağlantını ve sayfanın açılıp açılmadığını kontrol et. Sayfayı yenile. Sorun devam ederse bölüm bağlantısını ve karşılaştığın hatayı destek ekibine ilet; şifre veya oturum bilgilerini paylaşma.","Teknik","mailto:"+supportEmail),
  faq("Nasıl yorum yapabilirim?","Oturum açıp manga bölümündeki yorum alanını kullan. Hikâyeyi açığa çıkaran metinlerde Spoiler içeriyor seçeneğini işaretle. Yanıtla ve Beğen seçenekleri de bölüm yorumlarında bulunur.","Yorumlar","/mangalar"),
  faq("Manga nasıl değerlendirilir?","Oturum açıp seri detayında Manga değerlendirmeleri bölümünde 1–5 yıldız ver ve görüşünü yaz. Değerlendirmeni güncelleyebilir veya silebilirsin.","Yorumlar","/mangalar"),
  faq("Hata bildirmek istiyorum.","Sorunu, ilgili sayfanın bağlantısını ve mümkünse hata mesajını destek e-postasına gönder. Parola, erişim anahtarı veya özel kullanıcı bilgilerini paylaşma.","Teknik","mailto:"+supportEmail),
  faq("İçerik şikayetinde bulunmak istiyorum.","Yorum veya değerlendirmede Bildir seçeneğini kullan. Telif veya içerik kaldırma taleplerinde ilgili sayfayı ve talebinin gerekçesini destek ekibine ilet.","İçerik","/telif"),
  faq("Destek ekibine ulaşmak istiyorum.","Bize "+supportEmail+" adresinden ulaşabilirsin. Şifre veya doğrulama kodu gönderme.","Diğer","mailto:"+supportEmail),
  faq("Profil fotoğrafımı veya bannerımı nasıl değiştiririm?","Profil sayfasında düzenleme seçeneğinden cihazındaki görseli yükleyebilirsin; profil görseli için URL girmen gerekmez.","Hesap","/profil"),
  faq("Gizlilik ve kullanım koşullarını nereden okuyabilirim?","Gizlilik Politikası ve Kullanım Koşulları sayfalarında Manga Moe'nun veri işleme ve kullanım kurallarını inceleyebilirsin.","Gizlilik","/gizlilik")
 ],
 links:[{label:"İletişim",href:"/iletisim"},{label:"Gizlilik",href:"/gizlilik"},{label:"Kullanım Koşulları",href:"/kosullar"},{label:supportEmail,href:"mailto:"+supportEmail}]
};
export function parseSupport(raw?:string):SupportConfig {
 try {const parsed=supportSchema.safeParse(JSON.parse(raw||"null"));if(parsed.success)return parsed.data;}catch{/* use defaults */}
 return defaultSupport;
}
export function supportEnabled(raw?:string){return parseSupport(raw).enabled}
const normalize=(s:string)=>s.toLocaleLowerCase("tr").replaceAll("ı","i").normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/g," ").trim();
const aliases:Record<string,string[]> = {
 "google":["google","gmail"],
 "mal":["mal","myanimelist","my anime list"],
 "şifrem":["sifre","parola","password"],
 "görselleri":["resim","gorsel","panel","yuklenmiyor","bozuk","acilmiyor"],
 "favorilere":["favori","favoriler","favorilere"],
 "yorum":["yorum","spoiler","yanit"],
 "değerlendirilir":["puan","yildiz","inceleme","degerlendirme"],
 "hesap oluşturabilirim":["kayit","uye","hesap olustur"],
 "okuma geçmişim":["gecmis","kaldigim","devam"],
 "profil fotoğrafımı":["avatar","banner","profil fotografi"]
};
const matchConcept=(q:string,key:string)=>aliases[key].some(a=>q.split(" ").includes(a)||q.includes(a+" ")||q.endsWith(" "+a)||q===a);
export function answerSupport(query:string,config:SupportConfig,a:Availability) {
 const q=normalize(query);
 if(!q)return null;
 // Capability answers cannot be made misleading by a customized FAQ.
 if(matchConcept(q,"google"))return faq("Google ile nasıl giriş yapabilirim?",a.online&&a.google?"Profil sayfasındaki Google ile Oturum Aç seçeneğini kullanabilirsin. Google'ın doğrulama ekranını tamamla. Sorun yaşarsan destek ekibine yaz.":"Google ile giriş şu anda yapılandırılmış olarak görünmüyor. Kullanılabilir olduğunda Profil ekranında gösterilir. E-posta ve şifre ile giriş seçeneği için profilini aç.","Hesap","/profil");
 if(matchConcept(q,"mal"))return faq("MAL hesabımı nasıl bağlarım?",a.online&&a.mal?"Profil sayfasından MyAnimeList bağlama işlemini başlatabilirsin. MAL izin ekranını tamamla. Hesabın bağlanmazsa tekrar dene veya destek ekibine yaz.":"MyAnimeList hesabı bağlama işlemi bu ortamda henüz etkin görünmüyor. Destek ekibine ulaşabilirsin; manga katalog verilerinin kullanılabilmesi, kişisel MAL hesabı bağlamanın aktif olduğu anlamına gelmez.","MAL","/profil");
 if(matchConcept(q,"şifrem"))return defaultSupport.questions[4];
 const exact=config.questions.find(x=>normalize(x.question)===q);
 if(exact){
  if(!a.online&&["Hesap","Yorumlar"].includes(exact.category))return faq(exact.question,"Üyelik gerektiren işlemler şu anda bu ortamda kullanılamıyor. Sorun devam ederse destek ekibine ulaş.",exact.category,"mailto:"+supportEmail);
  return exact;
 }
 if(q.length<3)return null;
 const words=q.split(" ").filter(w=>w.length>=3&&!["nasil","nerede","neden","hangi","icin","bir","ile","ben","istiyorum"].includes(w));
 let highest=0,best:SupportConfig["questions"][number]|null=null;
 for(const entry of config.questions){
  const question=normalize(entry.question);
  const matched=words.filter(w=>question.split(" ").some(t=>t===w||t.startsWith(w)&&w.length>=4)).length;
  let score=matched/(Math.max(1,words.length));
  for(const key of Object.keys(aliases))if(question.includes(normalize(key))&&matchConcept(q,key))score=Math.max(.85,score);
  if(score>highest){highest=score;best=entry;}
 }
 if(!a.online&&best&&["Hesap","Yorumlar"].includes(best.category))return faq(best.question,"Üyelik gerektiren işlemler şu anda bu ortamda kullanılamıyor. Sorun devam ederse destek ekibine ulaş.",best.category,"mailto:"+supportEmail);
 return highest>=.6?best:null;
}
