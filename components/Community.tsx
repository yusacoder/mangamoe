"use client";
import Requests from "./Requests"
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { State } from "@/lib/model";
import { send } from "@/lib/client-data";
export default function Community({
  s,
  subject,
  notify,
}: {
  s: State;
  subject: string;
  notify: (m: string) => void;
}) {
  const apply = subject === "basvuru",
    request = subject === "talepler",
    kind = apply ? "application" : request ? "request" : "comment",
    react = request ? "vote" : "like";
  const [reply, to] = useState(""),
    router = useRouter();
  if(request)return <Requests s={s} notify={notify}/>
  const posts = s.actions
    .filter((a) => a.kind === kind && a.subject === subject)
    .sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned));
  async function act(body: object) {
    try {
      await send("activity", body);
      router.refresh();
      to("");
      notify("Kaydedildi.");
      return true;
    } catch {
      notify("İşlem tamamlanamadı.");
      return false;
    }
  }
  return (
    <section>
      <h2>{apply ? "Ekibe katıl" : request ? "Seri öner" : "Yorumlar"}</h2>
      {s.user ? (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const form = e.currentTarget,
              f = new FormData(form);
            if (
              await act({
                kind,
                subject,
                reply: reply || undefined,
                body: f.get("body"),
                spoiler: f.has("spoiler"),
              })
            )
              form.reset();
          }}
        >
          {reply && (
            <button type="button" onClick={() => to("")}>
              Yanıttan vazgeç
            </button>
          )}
          <textarea
            name="body"
            required
            maxLength={2500}
            placeholder={
              apply
                ? "Rol, deneyim ve iletişim bilgilerin"
                : request
                  ? "Manga adı ve açıklama"
                  : "Yorumunu yaz…"
            }
          />
          {kind === "comment" && (
            <label>
              <input type="checkbox" name="spoiler" /> Spoiler içeriyor
            </label>
          )}
          <button className="btn">Gönder</button>
        </form>
      ) : s.online ? (
        <Link href="/profil">Katılmak için oturum aç</Link>
      ) : (
        <p>
          Üyelik açıldığında buradan{" "}
          {apply
            ? "başvurabilirsin."
            : request
              ? "öneri gönderebilirsin."
              : "yorum yazabilirsin."}
        </p>
      )}
      {posts.map((p) => (
        <div key={p.id} className="panel">
          {p.pinned && "📌 "}@{p.username}
          {p.reply && " → @" + posts.find((x) => x.id === p.reply)?.username}
          {p.spoiler ? (
            <details>
              <summary>Spoilerı göster</summary>
              {p.body}
            </details>
          ) : (
            <p>{p.body}</p>
          )}
          <div className="row">
            <button
              disabled={!s.user}
              onClick={() => act({ kind: react, subject: p.id })}
            >
              {request ? "Oy ver" : "Beğen"} ·{" "}
              {
                s.actions.filter((a) => a.kind === react && a.subject === p.id)
                  .length
              }
            </button>
            {s.user && (
              <>
                {!request && <button onClick={() => to(p.id)}>Yanıtla</button>}
                <button
                  onClick={() => {
                    const body = prompt("Şikâyet nedeni");
                    if (body) act({ kind: "report", subject: p.id, body });
                  }}
                >
                  Şikâyet
                </button>
              </>
            )}
          </div>
        </div>
      ))}
    </section>
  );
}
