"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { browser, send } from "@/lib/client";
import { art, split, safeUrl, type State } from "@/lib/model";
import styles from "./Account.module.css";
export default function Account({
  s,
  page,
  id,
  notify,
}: {
  s: State;
  page: string;
  id: string;
  notify: (m: string) => void;
}) {
  const [signup, toggle] = useState(false),
    [busy, setBusy] = useState(false),
    [passwordVisible, setPasswordVisible] = useState(false),
    [authMessage, setAuthMessage] = useState(""),
    [qr, setQr] = useState(""),
    [factor, setFactor] = useState(""),
    router = useRouter(),
    query = useSearchParams();
  const me = s.user,
    member = id ? s.people.find((x) => x.username === id) : me;
  const store = s.items.filter((x) => x.kind === "magaza");
  const list = s.people
    .filter((p) => p.role !== "Üye")
    .sort((a, b) => Number(b.role === "Kurucu") - Number(a.role === "Kurucu"));
  const done = () => {
      router.refresh();
      notify("İşlem tamamlandı.");
    },
    fail = () => notify("İşlem tamamlanamadı. Bilgileri kontrol et.");
  async function run(op: string, data: object = {}) {
    try {
      const response = await send(op, data);
      done();
      if (response.name) notify("Hediyen · " + response.name);
    } catch {
      fail();
    }
  }
  if (page === "ekip")
    return (
      <div className="row">
        {list.length ? (
          list.map((p) => (
            <Link key={p.id} className="panel" href={"/profil/" + p.username}>
              {p.username} · {p.role}
            </Link>
          ))
        ) : (
          <p>Ekip listesi henüz yayımlanmadı.</p>
        )}
      </div>
    );
  if (page === "magaza")
    return (
      <>
        {me && (
          <button className="btn" onClick={() => run("gift")}>
            Günlük hediyeyi aç
          </button>
        )}
        {store.length ? (
          <div className="grid">
            {store.map((x) => (
              <div key={x.id}>
                <img src={art(x.data.cover)} alt="" />
                {x.data.title}
                {split(me?.profile.owned).includes(x.id) && " ✓"}
              </div>
            ))}
          </div>
        ) : (
          <p>Henüz ürün eklenmedi.</p>
        )}
      </>
    );
  if (page === "liderler")
    return (
      <>
        {s.people
          .filter((x) => x.profile.points)
          .sort((a, b) => +b.profile.points - +a.profile.points)
          .map((x, i) => (
            <p key={x.id}>
              {i + 1}. {x.username} · {x.profile.points} bölüm
            </p>
          ))}
        {!s.people.some((x) => x.profile.points) && (
          <p>Henüz sıralama için yeterli okuma verisi yok.</p>
        )}
      </>
    );
  if (!s.config)
    return (
      <div className="panel">
        <h2>Üyelik henüz açılmadı</h2>
        <p>Okuma geçmişine ve kitaplığına bu cihazdan erişebilirsin.</p>
        <Link className="btn" href="/kutuphanem">
          Kütüphanem
        </Link>
      </div>
    );
  const auth = browser(s.config).auth;
  if (page === "bildirimler")
    return me ? (
      <>
        <button onClick={() => run("seen")}>Tümünü okundu işaretle</button>
        {s.alerts.map((a) => (
          <p className={a.seen ? "" : "active"} key={a.id}>
            {a.body}
          </p>
        ))}
      </>
    ) : (
      <Link href="/profil">Oturum aç</Link>
    );
  if (!member)
    return (
      <section className={styles.shell} aria-labelledby="moe-auth-title">
        <div className={styles.brand}>
          <img src="/moe-logo.svg" alt="Manga Moe" width="112" height="44" />
          <p>Manga, manhwa ve manhua dünyana hoş geldin.</p>
        </div>
        <div className={styles.card}>
          <h2 id="moe-auth-title">{signup ? "Hesap oluştur" : "Oturum aç"}</h2>
          <p>
            {signup
              ? "Okuma listeni oluştur ve favorilerini sakla."
              : "Kaldığın yerden okumaya devam et."}
          </p>
          <form
            className={styles.form}
            onSubmit={async (e) => {
              e.preventDefault();
              if (busy) return;
              const data = new FormData(e.currentTarget);
              const credentials = {
                email: String(data.get("email")).trim(),
                password: String(data.get("password")),
              };
              setAuthMessage("");
              setBusy(true);
              try {
                const result = signup
                  ? await auth.signUp({
                      ...credentials,
                      options: {
                        data: { username: String(data.get("username")).trim() },
                        emailRedirectTo: new URL(
                          "/auth/callback",
                          window.location.origin,
                        ).href,
                      },
                    })
                  : await auth.signInWithPassword(credentials);
                if (result.error) {
                  setAuthMessage(
                    signup
                      ? "Kayıt tamamlanamadı. Kullanıcı adını, e-postanı ve şifreni kontrol et."
                      : "Oturum açılamadı. Bilgilerini ve e-posta doğrulamasını kontrol et.",
                  );
                  return;
                }
                if (result.data.session) {
                  await send("signin").catch(() => {});
                  router.replace("/profil");
                  router.refresh();
                } else {
                  setAuthMessage(
                    "Doğrulama bağlantısı için e-postanı kontrol et.",
                  );
                }
              } catch {
                setAuthMessage("Bağlantı kurulamadı. Lütfen tekrar dene.");
              } finally {
                setBusy(false);
              }
            }}
          >
            {signup && (
              <label>
                Kullanıcı adı
                <input
                  name="username"
                  required
                  autoComplete="username"
                  placeholder="Kullanıcı adın"
                  pattern="[A-Za-z0-9_]{3,30}"
                  minLength={3}
                  maxLength={30}
                />
              </label>
            )}
            <label>
              E-posta
              <input
                type="email"
                required
                name="email"
                autoComplete="email"
                placeholder="ornek@eposta.com"
                maxLength={254}
              />
            </label>
            <label>
              Şifre
              <span className={styles.password}>
                <input
                  type={passwordVisible ? "text" : "password"}
                  name="password"
                  required
                  minLength={signup ? 10 : undefined}
                  autoComplete={signup ? "new-password" : "current-password"}
                  placeholder="Şifren"
                />
                <button
                  type="button"
                  className={styles.reveal}
                  onClick={() => setPasswordVisible(!passwordVisible)}
                  aria-pressed={passwordVisible}
                >
                  {passwordVisible ? "Gizle" : "Göster"}
                </button>
              </span>
            </label>
            {signup && (
              <aside className={styles.warning}>
                <strong>Önemli:</strong> Manga Moe&apos;da şifre sıfırlama
                özelliği bulunmamaktadır. Hesabınıza erişiminizi kaybetmemek
                için şifrenizi güvenli bir yerde saklayınız.
              </aside>
            )}
            <p className={styles.status} role="status" aria-live="polite">
              {authMessage ||
                (query.get("auth") === "failed"
                  ? "Oturum doğrulanamadı. Lütfen tekrar dene."
                  : "")}
            </p>
            <button className={styles.primary} disabled={busy}>
              {busy ? "Bekleyin…" : signup ? "Kayıt ol" : "Oturum aç"}
            </button>
          </form>
          <button
            className={styles.switch}
            type="button"
            disabled={busy}
            onClick={() => {
              toggle(!signup);
              setPasswordVisible(false);
              setAuthMessage("");
            }}
          >
            {signup
              ? "Zaten hesabın var mı? Oturum aç"
              : "Hesabın yok mu? Hesap oluştur"}
          </button>
          {s.config.google && (
            <>
              <div className={styles.separator}>
                <span>veya</span>
              </div>
              <button
                className={styles.google}
                disabled={busy}
                type="button"
                onClick={async () => {
                  if (busy) return;
                  setBusy(true);
                  setAuthMessage("");
                  try {
                    const result = await auth.signInWithOAuth({
                      provider: "google",
                      options: {
                        redirectTo: new URL(
                          "/auth/callback",
                          window.location.origin,
                        ).href,
                        queryParams: { prompt: "select_account" },
                      },
                    });
                    if (result.error) throw result.error;
                  } catch {
                    setAuthMessage("Google ile oturum açılamadı. Tekrar dene.");
                    setBusy(false);
                  }
                }}
              >
                <svg
                  aria-hidden="true"
                  width="19"
                  height="19"
                  viewBox="0 0 48 48"
                >
                  <path
                    fill="#4285F4"
                    d="M43.61 24.46c0-1.36-.12-2.66-.34-3.92H24v7.43h11.02c-.48 2.55-1.93 4.7-4.08 6.15v5h6.61c3.87-3.56 6.06-8.81 6.06-14.66Z"
                  />
                  <path
                    fill="#34A853"
                    d="M24 44c5.51 0 10.12-1.83 13.49-4.96l-6.61-5c-1.83 1.22-4.17 1.95-6.88 1.95-5.3 0-9.79-3.58-11.4-8.39H5.77v5.15A20 20 0 0 0 24 44Z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M12.6 27.6A12 12 0 0 1 12 24c0-1.25.22-2.47.6-3.6v-5.15H5.77A20 20 0 0 0 4 24c0 3.14.72 6.1 1.77 8.75l6.83-5.15Z"
                  />
                  <path
                    fill="#EA4335"
                    d="M24 12c3 0 5.68 1.03 7.8 3.05l5.85-5.85C34.1 5.9 29.51 4 24 4A20 20 0 0 0 5.77 15.25l6.83 5.15C14.21 15.58 18.7 12 24 12Z"
                  />
                </svg>
                Google ile oturum aç
              </button>
            </>
          )}
        </div>
      </section>
    );
  const p = member.profile,
    own = me?.id === member.id,
    frame = store.find((x) => x.id === p.frame);
  const followed = (kind: string) =>
    s.actions.some(
      (x) => x.kind === kind && x.member === me?.id && x.subject === member.id,
    );
  const seen = [...new Set(s.progress.map((x) => x.id))],
    favorite = s.items
      .filter((x) => seen.includes(x.id))
      .flatMap((x) => split(x.data.genres));
  return (
    <>
      <div className="panel profile">
        {(p.banner || p.bannerItem) && (
          <img
            className="backdrop"
            src={art(
              store.find((x) => x.id === p.bannerItem)?.data.cover || p.banner,
            )}
            alt=""
          />
        )}
        <div className="portrait">
          {p.avatar && <img src={art(p.avatar)} alt="" />}
          {frame && (
            <img className="frame" alt="" src={art(frame.data.cover)} />
          )}
        </div>
        <h2>
          {member.username} {p.badge}
        </h2>
        <small>{member.role}</small>
        <p>{p.bio}</p>
        {split(p.social)
          .filter((u) => safeUrl(u))
          .map((u) => (
            <a key={u} href={u} rel="noreferrer">
              {u} ↗{" "}
            </a>
          ))}
        <p>
          {
            s.actions.filter(
              (a) => a.kind === "follow" && a.subject === member.id,
            ).length
          }{" "}
          takipçi ·{" "}
          {
            s.actions.filter(
              (a) => a.kind === "follow" && a.member === member.id,
            ).length
          }{" "}
          takip edilen
        </p>
        {me && !own && (
          <div className="row">
            {["follow", "block"].map((k) => (
              <button
                key={k}
                className="btn"
                onClick={() => run("activity", { kind: k, subject: member.id })}
              >
                {k === "follow"
                  ? followed(k)
                    ? "Takibi bırak"
                    : "Takip et"
                  : followed(k)
                    ? "Engeli kaldır"
                    : "Engelle"}
              </button>
            ))}
          </div>
        )}
      </div>
      {own && me && (
        <>
          <section>
            <h2>Okuma istatistikleri</h2>
            <p>
              {seen.length} manga · {s.progress.length} bölüm ·{" "}
              {s.progress.reduce((v, x) => v + x.seen.length, 0)} sayfa ·{" "}
              {Math.floor(s.progress.reduce((v, x) => v + x.seconds, 0) / 60)}{" "}
              dakika
            </p>
            <p>
              Favori türler ·{" "}
              {[...new Set(favorite)]
                .sort(
                  (a, b) =>
                    favorite.filter((x) => x === b).length -
                    favorite.filter((x) => x === a).length,
                )
                .slice(0, 3)
                .join(", ")}
            </p>
            <Link href="/gecmis">Son okunanlar →</Link>
          </section>
          <section>
            <h2>Profil ayarları</h2>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                run("profile", {
                  data: Object.fromEntries(new FormData(e.currentTarget)),
                });
              }}
            >
              {Object.entries({
                avatar: "Fotoğraf URL",
                banner: "Banner URL",
                social: "Sosyal bağlantılar (virgülle ayır)",
                bio: "Biyografi",
              }).map(([k, l]) => (
                <label key={k}>
                  {l}
                  <input name={k} defaultValue={p[k]} />
                </label>
              ))}
              <label>
                Mağaza bannerı
                <select name="bannerItem" defaultValue={p.bannerItem}>
                  <option value="">Kendi bannerım</option>
                  {store
                    .filter(
                      (x) =>
                        x.data.type === "Banner" &&
                        split(p.owned).includes(x.id),
                    )
                    .map((x) => (
                      <option value={x.id} key={x.id}>
                        {x.data.title}
                      </option>
                    ))}
                </select>
              </label>
              <label>
                Çerçeve
                <select name="frame" defaultValue={p.frame}>
                  <option value="">Yok</option>
                  {store
                    .filter(
                      (x) =>
                        x.data.type !== "Banner" &&
                        split(p.owned).includes(x.id),
                    )
                    .map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.data.title}
                      </option>
                    ))}
                </select>
              </label>
              <label>
                <input
                  type="checkbox"
                  name="private"
                  value="Evet"
                  defaultChecked={p.private === "Evet"}
                />{" "}
                Profil ayrıntılarını gizle
              </label>
              <button className="btn">Kaydet</button>
            </form>
          </section>
          <section>
            <h2>MyAnimeList</h2>
            <div className="row">
              <button
                className="btn"
                onClick={() =>
                  window.location.assign(
                    new URL("/api/mal", window.location.origin).toString(),
                  )
                }
              >
                {s.mal ? "Listeyi yenile" : "Hesabımı bağla"}
              </button>
              {s.mal && (
                <button onClick={() => run("unlink")}>Bağlantıyı kaldır</button>
              )}
            </div>
            <div className="grid">
              {s.mal?.map((x) => (
                <a href={safeUrl(x.mal_url)} key={x.mal_url}>
                  <img src={art(x.cover)} alt="" loading="lazy" />
                  {x.title} {x.favorite && "♥"} {x.reading}
                </a>
              ))}
            </div>
          </section>
          <section>
            <h2>Oturum ve güvenlik</h2>
            <button
              className="chip"
              onClick={async () => {
                const f = await auth.mfa.listFactors();
                if (f.data?.totp.length) setFactor(f.data.totp[0].id);
                else {
                  const res = await auth.mfa.enroll({ factorType: "totp" });
                  if (res.error) return fail();
                  setQr(res.data.totp.qr_code);
                  setFactor(res.data.id);
                }
              }}
            >
              İki aşamalı doğrulama
            </button>
            {factor && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const code = String(
                    new FormData(e.currentTarget).get("code"),
                  );
                  const r = await auth.mfa.challengeAndVerify({
                    factorId: factor,
                    code,
                  });
                  if (r.error) fail();
                  else
                    location.assign(s.access.length ? "/yonetim" : "/profil");
                }}
              >
                {qr && <img width="210" alt="Doğrulama QR kodu" src={qr} />}
                <input
                  name="code"
                  placeholder="6 haneli kod"
                  required
                  pattern="[0-9]{6}"
                />
                <button className="btn">Doğrula</button>
              </form>
            )}
            <div className="row">
              <button
                onClick={() => auth.signOut({ scope: "others" }).then(done)}
              >
                Diğer oturumları kapat
              </button>
              <button
                onClick={() => auth.signOut().then(() => location.reload())}
              >
                Çıkış yap
              </button>
              {me.role !== "Kurucu" && (
                <button
                  onClick={async () => {
                    if (
                      prompt(
                        "Hesabını kalıcı olarak silmek için kullanıcı adını yaz.",
                      ) === me.username
                    )
                      try {
                        await send("deleteSelf", { confirm: me.username });
                        location.reload();
                      } catch {
                        fail();
                      }
                  }}
                >
                  Hesabımı sil
                </button>
              )}
            </div>
          </section>
        </>
      )}
    </>
  );
}
