# Manga Moe

Next.js App Router, TypeScript ve Supabase. Node 24 kullanılır. `npm ci`, ardından `npm run dev`. Vercel yapılandırması depoda. Önizleme dalı canlı siteye otomatik olarak birleştirilmez. Eski sayfa `backup/pre-next-8356cba` dalındadır.

## Veritabanı olmadan

Ortam değişkenlerini boş bırakın. Altı özgün kısa çizgi öykü ve okuyucu rehberi yalnızca bağlantısız katalogda bulunur. Çizimler ve metinler yapay zekâ desteğiyle hazırlanmıştır. Üyelik ve yönetim işlemleri kapalıdır. Kitaplık, geçmiş, görünüm ve yer imleri tarayıcıya yazılır. Yerel kayıtlar hesaba aktarılmaz. Bağlantı kurulduğunda katalog yalnızca yeni projenin yayımlanmış içeriklerini gösterir.

## Yeni hesabın kurulumu

1. Yalnızca Manga Moe için açılan yeni hesaptaki boş Supabase projesini kullanın. SQL editöründe `supabase/migrations/001_moe.sql` çalıştırın. Storage için iki özel bucket kurulur. Zamanlanmış içerikler yayın tarihinde kendiliğinden görünür. Bildirim dağıtımı ve sayaç temizliği için pg_cron eklentisini etkinleştirip `supabase/schedule.sql` çalıştırın.
2. Auth içinde e-posta doğrulama ve TOTP etkin olsun. Site URL ve izin verilen dönüş adreslerini yeni projenin alan adlarıyla sınırlandırın. Genel kayıtları açmadan önce iletişim, gizlilik, KVKK ve diğer metinleri doğrulayıp doldurun.
3. Mevcut mangamoe Vercel projesinin önizleme ortamına yeni projenin MOE_PROJECT_REF, MOE_SUPABASE_URL, MOE_PUBLISHABLE_KEY, MOE_SECRET_KEY değerlerini ekleyin. URL yalnızca https://REF.supabase.co biçimindedir. Gizli anahtarı yalnız sunucu ortamında saklayın. Yeniden dağıtın. Varsayılan SUPABASE değişkenleri okunmaz.
4. Kurucu önce geçici ve benzersiz bir kullanıcı adıyla kaydolup e-postasını doğrular. Yusha adı ayrılmıştır. Yeni hesabın sahibini Auth ekranında doğrulayın ve UUID değerini alın. Yalnız SQL editöründe bir kez `select public.claim_founder('DOĞRULANMIŞ_UUID'::uuid);` çalıştırın. Çıkış yapıp yeniden girin. Profilde TOTP kaydı ve doğrulaması sonrası /yonetim açılır. MOE_FOUNDER_IPS opsiyonel virgülle ayrılmış sabit Vercel IP listesidir. IP değişirse kaldırıp tekrar dağıtın.
5. MOE_IMPORT_HOSTS yalnızca görsel aktarmaya yetkili olduğunuz, güvendiğiniz HTTPS sunucularının tam alan adlarıdır. Boşsa URL aktarımı kapalıdır. ZIP sınırı açılmış toplam 300 MiB, bölüm başına 500 sayfa, tek görsel 32 MiB ve 50 MP. Büyük yüklemeler tarayıcıdan imzalı TUS ile karantinaya gider. Sunucu dosyayı doğrulayıp WebP olarak özel alana yazar. Başarısız dosyalarda yeniden dene seçeneğini kullanın. Yenilemeden sonra kısmi TUS aktarımı için aynı dosyayı yeniden seçin. Süresi dolmuş karantina ve kullanılmayan dosyalar için Storage API üzerinden temizlik planlayın. Sayfa okuma bağlantıları bir saat geçerlidir. R2 sağlayıcısı kurulu değildir.
6. MAL_CLIENT_ID ile resmî katalog araması açılır. Anahtar yoksa katalog için Jikan kullanılır. Hesap bağlamak için MAL_CLIENT_SECRET ve MAL_CALLBACK ekleyin, dönüş adresini MAL uygulamasına birebir kaydedin. Profil izinli listenin ilk 5000 kaydını ve erişilebilen herkese açık favorileri alır. Erişim belirteci kalıcı tutulmaz. Yenilemek için yeniden yetki verilir. Bu entegrasyon bölüm görseli almaz.

## Kontrol

`npm run typecheck`, `npm run lint`, `npm test`, `npm run build`. SQL testleri PGlite üzerinde taklit Auth ve Storage şemalarıyla çalışır. Gerçek servisleri çağırmaz. Tarayıcı testi için bağlantısız derlemeyi `npm start -- -H 127.0.0.1 -p 3199` ile açıp CHROME değişkenini Chromium dosyasına, UI_BASE değerini http://127.0.0.1:3199 adresine ayarlayarak `npm run test:ui` çalıştırın.

Canlı geçişten önce yeni hesapta iki ayrı kullanıcıyla RLS, oturum, MFA, imzalı yükleme ve bildirim testleri yapın. Gerçek iOS Safari ile dokunma, yön değişimi ve büyük Webtoon bölümlerini doğrulayın. İlk sürümde katalog ve yönetim listelerinde ilk 1000 kayıt sınırı, haberler için Markdown editörü, uygulama içi bildirim ve temel moderasyon bulunur. Ticari ödeme, arka planda MAL senkronizasyonu ve tam çevrimdışı bölüm indirme pakete dahil değildir.
