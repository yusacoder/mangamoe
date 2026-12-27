"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { browser, send } from "@/lib/client";
import { art, split, safeUrl, type State } from "@/lib/model";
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
    [qr, setQr] = useState(""),
    [factor, setFactor] = useState(""),
    router = useRouter();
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
      <form
        className="panel"
        onSubmit={async (e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget),
            credentials = {
              email: String(data.get("email")),
              password: String(data.get("password")),
            };
          const result = signup
            ? await auth.signUp({
                ...credentials,
                options: { data: { username: data.get("username") } },
              })
            : await auth.signInWithPassword(credentials);
          if (result.error) return fail();
          if (result.data.session) {
            await send("signin").catch(() => {});
            location.reload();
          } else notify("Doğrulama için e-postanı kontrol et.");
        }}
      >
        <h2>{signup ? "Kayıt ol" : "Oturum aç"}</h2>
        {signup && (
          <input
            name="username"
            placeholder="Kullanıcı adı"
            required
            pattern="[A-Za-z0-9_]{3,30}"
          />
        )}
        <input type="email" required name="email" placeholder="E-posta" />
        <input
          type="password"
          name="password"
          required
          minLength={10}
          placeholder="Şifre"
        />
        <button className="btn">{signup ? "Kayıt ol" : "Oturum aç"}</button>
        <button type="button" onClick={() => toggle(!signup)}>
          {signup ? "Zaten hesabım var" : "Hesap oluştur"}
        </button>
      </form>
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
