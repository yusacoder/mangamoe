"use client";
import {StaffBadge} from "./StaffBadge";
import Inbox from "./Inbox"
import Link from "next/link";
import dynamic from "next/dynamic";
import {publicProfileLinks} from "@/lib/public-profile-links";
const SocialPrivacy=dynamic(()=>import("./SocialPrivacy"),{ssr:false,loading:()=> <p role="status">Gizlilik ayarları yükleniyor…</p>});
const ProfileReaderStatus=dynamic(()=>import("./ReaderSocial").then(m=>m.ProfileReaderStatus),{ssr:false});
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { browser, send, clearPrivateClientState } from "@/lib/client";
import { art, split, safeUrl, link, read, type State } from "@/lib/model";
import {
  BookOpen,
  BookMarked,
  Bookmark,
  Clock3,
  ChevronRight,
  Edit3,
  ExternalLink,
  Heart,
  Link2,
  LogOut,
  ShieldCheck,
  ShoppingBag,
  UserRound,
  Users,
  LayoutDashboard,
  LockKeyhole,
  LibraryBig,
} from "lucide-react";
import profileStyles from "./Profile.module.css";
import ProfileImageEditor from "./ProfileImageEditor";
import { profileImageVariant } from "@/lib/profile-media";
import { normalizeUsername, USERNAME_PATTERN } from "@/lib/username";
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
  const query = useSearchParams();
  const requestedTab = query.get("sekme"), requestedSignup=query.get("kayit")==="1";
  const validTabs = [
    "overview",
    "favorites",
    "history",
    "read",
    "planned",
    "completed",
    "comments",
    "reviews",
    "edit",
    "mal",
    "security",
    "social",
  ] as const;
  type ProfileTab = (typeof validTabs)[number];
  const [signup, toggle] = useState(query.get("kayit") === "1"),
    [busy, setBusy] = useState(false),
    [passwordVisible, setPasswordVisible] = useState(false),
    [authMessage, setAuthMessage] = useState(""),
    [profileTab, setProfileTab] = useState<ProfileTab>(
      validTabs.includes(requestedTab as ProfileTab)
        ? (requestedTab as ProfileTab)
        : "overview",
    ),
    [qr, setQr] = useState(""),
    [factor, setFactor] = useState(""),
    router = useRouter();
  useEffect(()=>{
    setProfileTab(requestedTab && validTabs.includes(requestedTab as ProfileTab)?requestedTab as ProfileTab:"overview");
  // Only URL changes should select a tab, not ordinary profile re-renders.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[requestedTab]);
  useEffect(()=>toggle(requestedSignup),[requestedSignup]);
  const me = s.user,
    member =
      !id || me?.username === id ? me : s.people.find((x) => x.username === id);
  const store = s.items.filter((x) => x.kind === "magaza");
  const list = s.people
    .filter((p) => p.role === "Kurucu"||p.duties?.length)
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
            <div key={p.id} className="panel"><Link href={"/profil/" + p.username}>{p.username}</Link> · <StaffBadge person={p} full/></div>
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
  const auth = () => browser(s.config!).auth;
  if (page === "bildirimler")
    return me ? (
<Inbox key={me.id} member={me.id} alerts={s.alerts} config={s.config} socialSelected={requestedTab==="social"}/>
    ) : (
      <Link href="/profil">Oturum aç</Link>
    );
  if(s.accountNotice&&!id)return <div className="panel"><p role="alert">{s.accountNotice}</p>
    <button className="chip" onClick={async()=>{await auth().signOut({scope:"local"});clearPrivateClientState();router.refresh()}}>Çıkış yap</button></div>;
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
                  ? await auth().signUp({
                      ...credentials,
                      options: {
                        data: { username: normalizeUsername(String(data.get("username"))) },
                        emailRedirectTo: new URL(
                          "/auth/callback",
                          window.location.origin,
                        ).href,
                      },
                    })
                  : await auth().signInWithPassword(credentials);
                if (result.error) {
                  setAuthMessage(
                    signup
                      ? "Kayıt tamamlanamadı. Kullanıcı adını, e-postanı ve şifreni kontrol et."
                      : "Oturum açılamadı. E-posta adresini ve şifreni kontrol et.",
                  );
                  return;
                }
                if (result.data.session) {
                  void send("signin").catch(() => {});
                  router.refresh();
                } else {
                  setAuthMessage(
                    "Oturum başlatılamadı. Lütfen tekrar oturum açmayı dene.",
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
                  pattern={USERNAME_PATTERN}
                  autoCapitalize="none"
                  spellCheck={false}
                  onChange={e => { e.currentTarget.value = normalizeUsername(e.currentTarget.value); }}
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
                    const result = await auth().signInWithOAuth({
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
    frame = store.find((x) => x.id === p.frame),
    banner = store.find((x) => x.id === p.bannerItem)?.data.cover || p.banner;
  const followed = (kind: string) =>
    s.actions.some(
      (x) => x.kind === kind && x.member === me?.id && x.subject === member.id,
    );
  const seen = [...new Set(s.progress.map((x) => x.id))],
    favorite = s.items
      .filter((x) => seen.includes(x.id))
      .flatMap((x) => split(x.data.genres));
  const followers = s.actions.filter(
    (a) => a.kind === "follow" && a.subject === member.id,
  ).length;
  const following = s.actions.filter(
    (a) => a.kind === "follow" && a.member === member.id,
  ).length;
  const topGenres = [...new Set(favorite)]
    .sort(
      (a, b) =>
        favorite.filter((x) => x === b).length -
        favorite.filter((x) => x === a).length,
    )
    .slice(0, 3);
  const favoriteBooks = s.items.filter(
    (i) => i.kind === "manga" && s.shelf[i.id] === "Favorilerim",
  );
  const recent = [...s.progress]
    .filter(
      (x) =>
        s.items.some((i) => i.id === x.id && i.kind === "manga") &&
        s.chapters.some((c) => c.id === x.chapter && c.book === x.id),
    )
    .sort((a, b) => b.time - a.time)
    .filter((x, i, a) => a.findIndex((y) => y.id === x.id) === i)
    .slice(0, 5);
  const profileTabs = [
    { id: "overview", label: "Genel Bakış", icon: LayoutDashboard },
    { id: "favorites", label: "Favoriler", icon: Heart },
    { id: "history", label: "Okuma Geçmişi", icon: Clock3 },
    { id: "read", label: "Okuduklarım", icon: BookOpen },
    { id: "planned", label: "Okuma Listem", icon: BookMarked },
    { id: "completed", label: "Tamamladıklarım", icon: Bookmark },
    { id: "comments", label: "Yorumlarım", icon: Users },
    { id: "reviews", label: "Değerlendirmelerim", icon: BookMarked },
    { id: "edit", label: "Profili düzenle", icon: Edit3 },
    { id: "mal", label: "MyAnimeList", icon: Link2 },
    { id: "security", label: "Güvenlik", icon: ShieldCheck },
    { id: "social", label: "Gizlilik ve Etkileşim", icon: LockKeyhole },
  ] as const;
  return (
    <div className={profileStyles.profilePage}>
      <section className={profileStyles.profileHeader}>
        <div className={profileStyles.profileBanner} aria-hidden="true">
          {banner && <picture><source media="(max-width: 520px)" srcSet={art(profileImageVariant(banner,"mobile"))}/><img src={art(banner)} alt="" /></picture>}
        </div>
        <div className={profileStyles.profileMain}>
          <div className={profileStyles.profileAvatar}>
            {p.avatar ? (
              <img
                className={profileStyles.avatarImage}
                src={art(p.avatar)}
                srcSet={profileImageVariant(p.avatar,256)!==p.avatar ? [256,512].map(n=>art(profileImageVariant(p.avatar,n as 256|512))+" "+n+"w").concat(art(p.avatar)+" 1024w").join(", "):undefined}
                sizes="(max-width:520px) 88px, 126px"
                alt={member.username + " profil fotoğrafı"}
              />
            ) : (
              <UserRound
                size={58}
                strokeWidth={1.2}
                aria-label="Profil fotoğrafı yok"
              />
            )}
            {frame && (
              <img
                className={profileStyles.avatarFrame}
                src={art(frame.data.cover)}
                alt=""
              />
            )}
          </div>
          <div className={profileStyles.profileInfo}>
            <div className={profileStyles.nameLine}>
              <h1 title={member.username}>{member.username}</h1>
              {p.badge && (
                <span className={profileStyles.badge}>{p.badge}</span>
              )}
              <StaffBadge person={member} full/>
              {me?.id===member.id&&s.access.length>0&&<Link prefetch={false} className="chip" href="/yonetim">Yönetim Paneli</Link>}
            </div>
            <p className={profileStyles.handle}>@{member.username}</p>
            {member.created_at && (
              <p className={profileStyles.handle}>
                Katılım:{" "}
                {new Date(member.created_at).toLocaleDateString("tr-TR", {
                  day: "numeric",
                  month: "long",
                  year: "numeric",
                })}
              </p>
            )}
            {p.bio && <p className={profileStyles.bio}>{p.bio}</p>}
            <div className={profileStyles.socialLinks}>
              {split(publicProfileLinks(p.social))
                .filter((u) => safeUrl(u))
                .map((u) => (
                  <a key={u} href={safeUrl(u)} rel="noreferrer" title={u}>
                    <Link2 size={15} />
                    <span>{u.replace(/^https:\/\/(?:www\.)?/i, "")}</span>
                    <ExternalLink size={13} />
                  </a>
                ))}
            </div>
            <div className={profileStyles.followStats}>
              <Users size={16} aria-hidden="true" />
              <span>
                <b>{followers.toLocaleString("tr-TR")}</b> takipçi
              </span>
              <span>
                <b>{following.toLocaleString("tr-TR")}</b> takip edilen
              </span>
            </div>
          </div>
          <div className={profileStyles.profileActions}>
            {own ? (
              <>
                <button
                  type="button"
                  className={profileStyles.actionSecondary}
                  onClick={() => setProfileTab("edit")}
                >
                  <Edit3 size={17} /> Profili düzenle
                </button>
                <Link className={profileStyles.actionPrimary} href="/magaza">
                  <ShoppingBag size={17} /> Mağaza
                </Link>
              </>
            ) : me ? (
              <>
                <button
                  className={profileStyles.actionPrimary}
                  onClick={() =>
                    run("activity", { kind: "follow", subject: member.id })
                  }
                >
                  <Users size={17} />{" "}
                  {followed("follow") ? "Takibi bırak" : "Takip et"}
                </button>
                <button
                  className={profileStyles.actionSecondary}
                  onClick={() =>
                    run("activity", { kind: "block", subject: member.id })
                  }
                >
                  <LockKeyhole size={17} />{" "}
                  {followed("block") ? "Engeli kaldır" : "Engelle"}
                </button>
              </>
            ) : null}
          </div>
        </div>
      </section>
      {!own && me && <ProfileReaderStatus member={me.id} target={member.id} config={s.config}/>}
      {own && me && (
        <>
          <nav
            className={profileStyles.profileNav}
            aria-label="Profil bölümleri"
          >
            {profileTabs.map(({ id, label, icon: Icon }) => (
              <button
                type="button"
                key={id}
                aria-pressed={profileTab === id}
                onClick={() => setProfileTab(id)}
              >
                <Icon size={18} aria-hidden="true" />
                {label}
              </button>
            ))}
          </nav>
          {profileTab==="social"&&<div className={profileStyles.tabContent}><SocialPrivacy member={me.id}/><Link className="btn ghost" href="/bildirimler?sekme=social">Tanışma İstekleri</Link></div>}
          <div
            hidden={profileTab !== "overview"}
            className={profileStyles.tabContent}
          >
            <section className={profileStyles.contentPanel}>
              <header className={profileStyles.sectionHeader}>
                <div>
                  <span className={profileStyles.kicker}>OKUMA YOLCULUĞUN</span>
                  <h2>Okuma istatistikleri</h2>
                </div>
                <Link href="/gecmis">
                  Geçmişi gör <ChevronRight size={17} />
                </Link>
              </header>
              <div className={profileStyles.statsGrid}>
                {[
                  {
                    label: "Okunan Manga",
                    value: s.profileStats?.manga ?? seen.length,
                    icon: BookMarked,
                  },
                  {
                    label: "Okunan Bölüm",
                    value: s.profileStats?.chapters ?? s.progress.length,
                    icon: BookOpen,
                  },
                  {
                    label: "Tamamlanan Seri",
                    value:
                      s.profileStats?.completed ??
                      Object.values(s.shelf).filter((v) => v === "Tamamladım")
                        .length,
                    icon: Bookmark,
                  },
                  {
                    label: "Favori Manga",
                    value: s.profileStats?.favorites ?? favoriteBooks.length,
                    icon: Heart,
                  },
                  {
                    label: "Yorum",
                    value:
                      s.profileStats?.comments ??
                      s.profileComments?.length ??
                      0,
                    icon: Users,
                  },
                  {
                    label: "Değerlendirme",
                    value:
                      s.profileStats?.reviews ?? s.profileReviews?.length ?? 0,
                    icon: BookMarked,
                  },
                ].map(({ label, value, icon: Icon }) => (
                  <div key={label} className={profileStyles.stat}>
                    <Icon size={20} />
                    <b>{value.toLocaleString("tr-TR")}</b>
                    <span>{label}</span>
                  </div>
                ))}
              </div>
              {topGenres.length > 0 && (
                <div className={profileStyles.genreRow}>
                  <span>Favori türlerin</span>
                  {topGenres.map((g) => (
                    <span className={profileStyles.genre} key={g}>
                      {g}
                    </span>
                  ))}
                </div>
              )}
            </section>
            <div className={profileStyles.overviewGrid}>
              <section className={profileStyles.contentPanel}>
                <header className={profileStyles.sectionHeader}>
                  <div>
                    <span className={profileStyles.kicker}>SON OKUNANLAR</span>
                    <h2>Kaldığın yerden</h2>
                  </div>
                  <Link href="/gecmis">
                    Tümü <ChevronRight size={17} />
                  </Link>
                </header>
                {recent.length ? (
                  <div className={profileStyles.recentList}>
                    {recent.map((x) => {
                      const item = s.items.find(
                        (i) => i.id === x.id && i.kind === "manga",
                      );
                      const chapter = s.chapters.find(
                        (c) => c.id === x.chapter && c.book === x.id,
                      );
                      return item && chapter ? (
                        <Link key={x.id} href={read(item.id, chapter.id)}>
                          <img
                            src={art(item.data.cover)}
                            alt=""
                            loading="lazy"
                          />
                          <div>
                            <b>{item.data.title}</b>
                            <span>
                              Bölüm {chapter.num} · Sayfa {x.page + 1}
                            </span>
                          </div>
                          <ChevronRight size={18} />
                        </Link>
                      ) : null;
                    })}
                  </div>
                ) : (
                  <div className={profileStyles.empty}>
                    <Clock3 size={28} />
                    <p>Henüz okumaya başlamadın.</p>
                    <Link href="/mangalar">
                      Mangaları keşfet <ChevronRight size={16} />
                    </Link>
                  </div>
                )}
              </section>
              <section className={profileStyles.contentPanel}>
                <header className={profileStyles.sectionHeader}>
                  <div>
                    <span className={profileStyles.kicker}>KÜTÜPHANEN</span>
                    <h2>Favorilerim</h2>
                  </div>
                  <Link href="/kutuphanem">
                    Tümü <ChevronRight size={17} />
                  </Link>
                </header>
                {favoriteBooks.length ? (
                  <div className={profileStyles.bookGrid}>
                    {favoriteBooks.slice(0, 6).map((item) => (
                      <Link key={item.id} href={link(item)}>
                        <img src={art(item.data.cover)} alt="" loading="lazy" />
                        <b>{item.data.title}</b>
                      </Link>
                    ))}
                  </div>
                ) : (
                  <div className={profileStyles.empty}>
                    <Heart size={28} />
                    <p>Favorilerine henüz manga eklemedin.</p>
                    <Link href="/kutuphanem">
                      Kitaplığım <ChevronRight size={16} />
                    </Link>
                  </div>
                )}
              </section>
            </div>
          </div>
          {["favorites", "read", "planned", "completed"].includes(
            profileTab,
          ) && (
            <section className={profileStyles.contentPanel}>
              <header className={profileStyles.sectionHeader}>
                <h2>{profileTabs.find((x) => x.id === profileTab)?.label}</h2>
                <Link href="/kutuphanem">
                  Kitaplığım <ChevronRight size={17} />
                </Link>
              </header>
              {(() => {
                const rows = s.items.filter(
                  (i) =>
                    i.kind === "manga" &&
                    (profileTab === "favorites"
                      ? s.shelf[i.id] === "Favorilerim"
                      : profileTab === "planned"
                        ? s.shelf[i.id] === "Okuyacağım"
                        : profileTab === "completed"
                          ? s.shelf[i.id] === "Tamamladım"
                          : seen.includes(i.id) ||
                            s.shelf[i.id] === "Okuyorum" ||
                            s.shelf[i.id] === "Tamamladım"),
                );
                return rows.length ? (
                  <div className={profileStyles.bookGrid}>
                    {rows.map((i) => (
                      <Link key={i.id} href={link(i)}>
                        <img src={art(i.data.cover)} alt="" loading="lazy" />
                        <b>{i.data.title}</b>
                      </Link>
                    ))}
                  </div>
                ) : (
                  <div className={profileStyles.empty}>
                    <BookOpen size={28} />
                    <p>Bu listede henüz manga yok.</p>
                  </div>
                );
              })()}
            </section>
          )}
          {profileTab === "history" && (
            <section className={profileStyles.contentPanel}>
              <header className={profileStyles.sectionHeader}>
                <h2>Okuma Geçmişi</h2>
                <Link href="/gecmis">
                  Okuma geçmişim <ChevronRight size={17} />
                </Link>
              </header>
              {s.progress.length ? (
                <div className={profileStyles.recentList}>
                  {[...s.progress]
                    .sort((a, b) => b.time - a.time)
                    .map((p) => {
                      const item = s.items.find((i) => i.id === p.id),
                        chapter = s.chapters.find(
                          (c) => c.id === p.chapter && c.book === p.id,
                        );
                      return item && chapter ? (
                        <Link key={p.chapter} href={read(item.id, chapter.id)}>
                          <img
                            src={art(item.data.cover)}
                            alt=""
                            loading="lazy"
                          />
                          <div>
                            <b>{item.data.title}</b>
                            <span>
                              Bölüm {chapter.num} · Sayfa {p.page + 1}
                            </span>
                          </div>
                          <ChevronRight size={18} />
                        </Link>
                      ) : null;
                    })}
                </div>
              ) : (
                <div className={profileStyles.empty}>
                  <Clock3 size={28} />
                  <p>Henüz okuma geçmişin yok.</p>
                </div>
              )}
            </section>
          )}
          {profileTab === "comments" && (
            <section className={profileStyles.contentPanel}>
              <header className={profileStyles.sectionHeader}>
                <h2>Yorumlarım</h2>
                <span>
                  {s.profileStats?.comments ?? s.profileComments?.length ?? 0}{" "}
                  yorum
                </span>
              </header>
              {s.profileComments?.length ? (
                <div className={profileStyles.activityList}>
                  {s.profileComments.map((x) => {
                    const c = s.chapters.find((c) => c.id === x.chapter_id),
                      bookId=x.book||c?.book,
                      item = s.items.find((i) => i.id === bookId);
                    const path=bookId?(x.chapter_id?read(bookId,x.chapter_id):x.external_label?"/paneller/"+bookId+"/"+x.external_label:"/manga/"+bookId):undefined;
                    const href=path?path+(x.page_id?"?panel="+encodeURIComponent(x.page_id):"")+"#yorum-"+(x.root?x.root+"-"+x.id:x.id):undefined;
                    return (
                      <article key={x.id}>
                        <div>
                          {href && item ? (
                            <Link href={href} prefetch={false}>
                              {item.data.title}{x.chapter_label||c?" · Bölüm "+(x.chapter_label||c?.variant||c?.num):""}{x.page_position?" · Sayfa "+x.page_position:""}
                            </Link>
                          ) : (
                            <span>Yorum</span>
                          )}
                          <small>
                            {new Date(x.created_at).toLocaleDateString("tr-TR")}
                          </small>
                        </div>
                        <p>
                          {x.spoiler ? "[Spoiler] " : ""}
                          {x.body}
                        </p>
                      </article>
                    );
                  })}
                </div>
              ) : (
                <div className={profileStyles.empty}>
                  <Users size={28} />
                  <p>Henüz yorum yapmadın.</p>
                </div>
              )}
              {(s.profileStats?.comments ?? 0) > 100 && (
                <p>En yeni 100 yorum gösteriliyor.</p>
              )}
            </section>
          )}
          {profileTab === "reviews" && (
            <section className={profileStyles.contentPanel}>
              <header className={profileStyles.sectionHeader}>
                <h2>Değerlendirmelerim</h2>
                <span>
                  {s.profileStats?.reviews ?? s.profileReviews?.length ?? 0}{" "}
                  değerlendirme
                </span>
              </header>
              {s.profileReviews?.length ? (
                <div className={profileStyles.activityList}>
                  {s.profileReviews.map((x) => {
                    const item = s.items.find((i) => i.id === x.book);
                    return (
                      <article key={x.id}>
                        <div>
                          {item ? (
                            <Link href={link(item)}>{item.data.title}</Link>
                          ) : (
                            <span>Manga değerlendirmesi</span>
                          )}
                          <small>
                            {new Date(
                              x.updated_at || x.created_at,
                            ).toLocaleDateString("tr-TR")}
                          </small>
                        </div>
                        <b aria-label={x.stars + " / 5 yıldız"}>
                          {"★".repeat(x.stars)}
                          {"☆".repeat(5 - x.stars)}
                        </b>
                        {x.body && <p>{x.body}</p>}
                      </article>
                    );
                  })}
                </div>
              ) : (
                <div className={profileStyles.empty}>
                  <BookMarked size={28} />
                  <p>Henüz değerlendirme yapmadın.</p>
                </div>
              )}
              {(s.profileStats?.reviews ?? 0) > 100 && (
                <p>En yeni 100 değerlendirme gösteriliyor.</p>
              )}
            </section>
          )}
          <div
            hidden={profileTab !== "edit"}
            className={profileStyles.tabContent}
          >
            <section className={profileStyles.contentPanel}>
              <header className={profileStyles.sectionHeader}>
                <div>
                  <span className={profileStyles.kicker}>HESAP MERKEZİ</span>
                  <h2>Profilini düzenle</h2>
                  <p>
                    Profil bilgilerini, görünümünü ve paylaşım tercihlerini
                    yönet.
                  </p>
                </div>
              </header>
              <form
                className={profileStyles.editor}
                key={member.username}
                onSubmit={async e => {
                  e.preventDefault();
                  if (busy || !me || me.role === "Kurucu") return;
                  const name = normalizeUsername(String(new FormData(e.currentTarget).get("username") || ""));
                  if (name === me.username) return;
                  setBusy(true);
                  try {
                    await send("rename", { username: name, expectedMember: me.id }, "username");
                    notify("Kullanıcı adın güncellendi. Eski profil bağlantın korunuyor.");
                    if (id) router.replace("/profil/" + name + "?sekme=edit");
                    router.refresh();
                  } catch (error) {
                    notify(error instanceof Error ? error.message : "Kullanıcı adı güncellenemedi.");
                  } finally { setBusy(false); }
                }}
              >
                <div>
                  <label>
                    Kullanıcı adı
                    <input name="username" defaultValue={member.username} required
                      autoComplete="username" autoCapitalize="none" spellCheck={false}
                      minLength={3} maxLength={30} pattern={USERNAME_PATTERN}
                      disabled={me?.role === "Kurucu" || busy}
                      onChange={e => { e.currentTarget.value = normalizeUsername(e.currentTarget.value); }}/>
                  </label>
                  <small>{me?.role === "Kurucu" ? "Kurucu kullanıcı adı korunur." : "Yalnızca küçük harf, rakam ve alt çizgi. 24 saatte bir değiştirilebilir."}</small>
                </div>
                {me?.role !== "Kurucu" && <button className={profileStyles.actionPrimary} disabled={busy}>Kullanıcı adını kaydet</button>}
              </form>
              <form
                className={profileStyles.editor}
                onSubmit={(e) => {
                  e.preventDefault();
                  run("profile", {
                    data: Object.fromEntries(new FormData(e.currentTarget)),
                  });
                }}
              >
                <div>
                  <h3>
                    <UserRound size={18} /> Profil bilgileri
                  </h3>
                  <ProfileImageEditor
                    kind="avatar"
                    current={p.avatar}
                    savedCrop={p.avatarCrop}
                    config={s.config}
                    onSaved={done}
                  />
                  <label>
                    Biyografi
                    <textarea name="bio" defaultValue={p.bio} />
                  </label>
                  <label>
                    Herkese açık diğer bağlantılar (virgülle ayır; Instagram ve Discord gizlidir)
                    <input name="social" defaultValue={p.social} />
                  </label>
                </div>
                <div>
                  <h3>
                    <LibraryBig size={18} /> Görünüm
                  </h3>
                  <ProfileImageEditor
                    kind="banner"
                    current={p.banner}
                    savedCrop={p.bannerCrop}
                    config={s.config}
                    onSaved={done}
                  />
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
                          <option key={x.id} value={x.id}>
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
                </div>
                <label className={profileStyles.privacy}>
                  <input
                    type="checkbox"
                    name="private"
                    value="Evet"
                    defaultChecked={p.private === "Evet"}
                  />{" "}
                  Profil ayrıntılarını gizle
                </label>
                <button className={profileStyles.actionPrimary}>Kaydet</button>
              </form>
            </section>
          </div>
          <div
            hidden={profileTab !== "mal"}
            className={profileStyles.tabContent}
          >
            <section className={profileStyles.contentPanel}>
              <header className={profileStyles.sectionHeader}>
                <div>
                  <span className={profileStyles.kicker}>BAĞLI HESAPLAR</span>
                  <h2>MyAnimeList</h2>
                  <p>Manga listeni bağla veya mevcut bağlantını yönet.</p>
                </div>
                <div className={profileStyles.inlineActions}>
                  <button
                    className={profileStyles.actionPrimary}
                    disabled={!s.config?.mal}
                    onClick={() =>
                      window.location.assign(
                        new URL(
                          "/api/mal?connect=1",
                          window.location.origin,
                        ).toString(),
                      )
                    }
                  >
                    {s.mal ? "Listeyi yenile" : "Hesabımı bağla"}
                  </button>
                  {s.mal && (
                    <button
                      className={profileStyles.actionSecondary}
                      onClick={() => run("unlink")}
                    >
                      Bağlantıyı kaldır
                    </button>
                  )}
                </div>
              </header>
              {!s.config?.mal && (
                <p role="status">
                  MyAnimeList hesap bağlantısı henüz yapılandırılmadı. Manga
                  kataloğu çalışmaya devam eder.
                </p>
              )}
              {query.get("mal") && (
                <p role="status">
                  {(
                    {
                      linked: "MyAnimeList hesabın ve manga listen bağlandı.",
                      denied: "MyAnimeList bağlantısına izin verilmedi.",
                      expired:
                        "Bağlantı oturumu geçersiz veya süresi dolmuş. Tekrar dene.",
                      rate: "Çok fazla bağlantı isteği gönderildi. Bir süre sonra tekrar dene.",
                      permission: "MyAnimeList API erişim izni doğrulanamadı.",
                      missing: "MyAnimeList kaydı bulunamadı.",
                      origin:
                        "MyAnimeList dönüş adresi yapılandırması uyuşmuyor.",
                      session: "Oturumun sona erdi. Yeniden giriş yap.",
                      disabled:
                        "MyAnimeList hesap bağlantısı henüz yapılandırılmadı.",
                      unavailable:
                        "MyAnimeList geçici olarak bağlanamadı. Tekrar dene.",
                    } as Record<string, string>
                  )[query.get("mal")!] ||
                    "MyAnimeList bağlantısı tamamlanamadı."}
                </p>
              )}
              {s.mal?.length ? (
                <div className={profileStyles.bookGrid}>
                  {s.mal.map((x, i) => (
                    <a
                      href={safeUrl(x.mal_url)}
                      key={(x.mal_url || x.title) + i}
                    >
                      <img src={art(x.cover)} alt="" loading="lazy" />
                      <b>{x.title}</b>
                      {(x.favorite || x.reading) && (
                        <span>
                          {x.favorite ? "♥ " : ""}
                          {x.reading}
                        </span>
                      )}
                    </a>
                  ))}
                </div>
              ) : (
                <div className={profileStyles.empty}>
                  <Link2 size={28} />
                  <p>
                    {s.mal
                      ? "Bağlı manga listende henüz içerik yok."
                      : "Henüz MyAnimeList hesabı bağlanmadı."}
                  </p>
                </div>
              )}
            </section>
          </div>
          <div
            hidden={profileTab !== "security"}
            className={profileStyles.tabContent}
          >
            <section className={profileStyles.contentPanel}>
              <header className={profileStyles.sectionHeader}>
                <div>
                  <span className={profileStyles.kicker}>HESAP KORUMASI</span>
                  <h2>Oturum ve güvenlik</h2>
                  <p>İki aşamalı doğrulama ve bağlı oturumlarını yönet.</p>
                </div>
              </header>
              <div className={profileStyles.securityRows}>
                <div>
                  <ShieldCheck size={22} />
                  <div>
                    <h3>İki aşamalı doğrulama</h3>
                    <p>Hesabının güvenliğini doğrulama koduyla artır.</p>
                  </div>
                  <button
                    className={profileStyles.actionPrimary}
                    onClick={async () => {
                      try {
                        const f = await auth().mfa.listFactors();
                        if (f.error) return fail();
                        if (f.data?.totp.length) {
                          setQr("");
                          setFactor(f.data.totp[0].id);
                        } else {
                          const res = await auth().mfa.enroll({
                            factorType: "totp",
                          });
                          if (res.error) return fail();
                          setQr(res.data.totp.qr_code);
                          setFactor(res.data.id);
                        }
                      } catch {
                        fail();
                      }
                    }}
                  >
                    Ayarla / doğrula
                  </button>
                </div>
                {factor && (
                  <form
                    className={profileStyles.mfaForm}
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const code = String(
                        new FormData(e.currentTarget).get("code"),
                      );
                      const r = await auth().mfa.challengeAndVerify({
                        factorId: factor,
                        code,
                      });
                      if (r.error) fail();
                      else {
                        location.assign(
                          s.access.length ? "/yonetim" : "/profil",
                        );
                      }
                    }}
                  >
                    {qr && <img width="210" alt="Doğrulama QR kodu" src={qr} />}
                    <label>
                      Doğrulama kodu
                      <input
                        name="code"
                        placeholder="6 haneli kod"
                        required
                        pattern="[0-9]{6}"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                      />
                    </label>
                    <button className={profileStyles.actionPrimary}>
                      Doğrula
                    </button>
                  </form>
                )}
                <div>
                  <LogOut size={22} />
                  <div>
                    <h3>Diğer oturumlar</h3>
                    <p>Diğer cihazlardaki oturumlarını kapat.</p>
                  </div>
                  <button
                    className={profileStyles.actionSecondary}
                    onClick={async () => {
                      const r = await auth().signOut({ scope: "others" });
                      if (r.error) fail();
                      else done();
                    }}
                  >
                    Diğer oturumları kapat
                  </button>
                </div>
                <div>
                  <LogOut size={22} />
                  <div>
                    <h3>Bu oturum</h3>
                    <p>Güvenli bir şekilde çıkış yap.</p>
                  </div>
                  <button
                    className={profileStyles.actionSecondary}
                    onClick={async () => {
                      const r = await auth().signOut();
                      if (r.error) fail();
                      else {
                        clearPrivateClientState();
                        location.reload();
                      }
                    }}
                  >
                    Çıkış yap
                  </button>
                </div>
                {me.role !== "Kurucu" && (
                  <div>
                    <LockKeyhole size={22} />
                    <div>
                      <h3>Hesabımı sil</h3>
                      <p>Hesabını kalıcı olarak sil. Bu işlem geri alınamaz.</p>
                    </div>
                    <button
                      className={profileStyles.danger}
                      onClick={async () => {
                        if (
                          prompt(
                            "Hesabını kalıcı olarak silmek için kullanıcı adını yaz.",
                          ) === me.username
                        )
                          try {
                            await send("deleteSelf", { confirm: me.username });
                            clearPrivateClientState();
                            location.reload();
                          } catch {
                            fail();
                          }
                      }}
                    >
                      Hesabımı sil
                    </button>
                  </div>
                )}
              </div>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
