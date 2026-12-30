"use client";
import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Markdown from "react-markdown";
import { art, localDate, type Fields, type Item } from "@/lib/model";
import { audiences, newsTypes, noticeTypes } from "@/lib/staff";
import {
  Bold,
  Italic,
  Heading,
  List,
  Link2,
  Image as ImageIcon,
  Smartphone,
  Monitor,
} from "lucide-react";
const Uploader = dynamic(() => import("./Uploader"));

export type RecordRow = {
  id: string;
  username: string;
  role: string;
  source: string;
  reader_label?:string;
  reader_external?:string;
  reader_page?:string;
  reader_position?:number;
  member: string;
  avatar: string;
  banner: string;
  bio: string;
  book: string;
  title: string;
  body: string;
  cover: string;
  alt: string;
  num: number;
  volume: string;
  description: string;
  manga: string;
  editor: string;
  author: string;
  variant: string;
  created_at: string;
  publish_at: string;
  updated: string;
  reason: string;
  state: string;
  response: string;
  action: string;
  kind: string;
  target: string;
  actor: string;
  ends: string;
  starts: string;
  sent_at: string;
  lift_reason: string;
  by_name: string;
  last_active: string;
  last_action: string;
  hidden: boolean;
  spoiler: boolean;
  spam: boolean;
  archived: boolean;
  success: boolean;
  founder: boolean;
  included?:boolean;
  featured?:boolean;
  sort_order?:number;
  team_roles?:string[];
  joined_at?:string;
  staff: boolean;
  suspended: boolean;
  banned: boolean;
  active: boolean;
  reports: number;
  likes: number;
  replies: number;
  total: number;
  latest: number;
  missing: number;
  delivered: number;
  reads: number;
  clicks: number;
  comments: number;
  warnings: number;
  data: Fields;
  duties: string[];
  limits: string[];
  sources: string[];
  files: string[];
  reasons: string[];
  root: string;
  chapter: string;
  grants: {
    role: string;
    paused: boolean;
    expires: string;
    granted_at: string;
  }[];
  notes: { note: string; created_at: string }[];
  old_value: unknown;
  new_value: unknown;
  snapshot: RecordRow;
  proposal: RecordRow;
  current_value: RecordRow;
};
export type Reply = {
  id: string;
  rows: RecordRow[];
  stats: Record<string, number>;
  before: string[];
  after: string[];
  problem?: string;
  pending?: boolean;
  decision?: string;
  duties: string[];
  owner: boolean;
};
export type Call = (
  op: string,
  p: object,
  read?: boolean,
  signal?: AbortSignal,
) => Promise<Reply>;
type Props = {
  books: Item[];
  row?: RecordRow;
  call: Call;
  done: (r: Reply) => void;
  owner: boolean;
};
export function Chapter({ row, books, call, done, owner }: Props) {
  const [openedAt] = useState(() => Date.now());
  const edit = row?.book ? row : undefined;
  const book = edit?.book || row?.id;
  const selected = book
    ? [
        {
          id: book,
          kind: "manga",
          data: { title: edit?.manga || row?.title || book },
        },
      ]
    : books;
  const initial = edit
    ? {
        files: edit.files || [],
        sources: edit.sources || [],
        fields: {
          title: edit.title,
          description: edit.description,
          volume: edit.volume,
          book: edit.book,
          num: String(edit.num),
          state: !edit.publish_at
            ? "Taslak"
            : Date.parse(edit.publish_at) > openedAt
              ? "Zamanlı"
              : "Yayında",
          date: edit.publish_at ? localDate(edit.publish_at) : "",
        },
      }
    : undefined;
  return (
    <>
      <h3>{edit ? "Bölümü düzenle" : "Bölüm ekle"}</h3>
      {edit?.publish_at && !owner && (
        <p>
          Yayındaki sayfaları değiştirdiğinde kurucu onayına gönderilir. Onay
          gelene kadar eski sürüm yayında kalır.
        </p>
      )}
      <Uploader
        items={selected}
        rows={{}}
        initial={initial}
        remove={async () => {
          throw Error("Silme için bölüm listesine dön.");
        }}
        commit={async (v, files) => {
          let reason: string | undefined;
          if (
            edit?.publish_at &&
            !owner &&
            (v.state !== "Yayında" ||
              JSON.stringify(files) !== JSON.stringify(edit.files))
          ) {
            reason = prompt("Kurucu için değişiklik gerekçesi")?.trim();
            if (!reason) return;
          }
          done(
            await call("chapterSave", {
              id: edit?.id,
              book: v.book,
              num: Number(v.num),
              volume: v.volume || "1",
              title: v.title || "",
              description: v.description || "",
              files,
              reason,
              publish:
                v.state === "Taslak"
                  ? null
                  : v.state === "Zamanlı"
                    ? v.date
                    : new Date().toISOString(),
            }),
          );
        }}
      />
    </>
  );
}
export function Editor({
  row,
  books,
  call,
  done,
  owner,
  notice,
  readonly,
}: { notice: boolean; readonly: boolean } & Props) {
  const [v, set] = useState<Fields>(() => ({
    ...Object.fromEntries(
      (notice
        ? ["title", "body", "image", "link", "button", "recipient"]
        : [
            "title",
            "description",
            "cover",
            "source",
            "tags",
            "related",
            "seoTitle",
            "seoDescription",
            "body",
          ]
      ).map((k) => [k, ""]),
    ),
    ...(notice
      ? { type: noticeTypes[0], audience: "all" }
      : { category: newsTypes[0] }),
    ...row?.data,
    ...(!notice && row?.data.category && !newsTypes.includes(row.data.category)
      ? { category: "Diğer" }
      : {}),
  }));
  const [date, setDate] = useState(
    (notice ? row?.starts : row?.publish_at)
      ? localDate(notice ? row!.starts : row!.publish_at)
      : "",
  );
  const [end, setEnd] = useState(row?.ends ? localDate(row.ends) : "");
  const [status, msg] = useState(""),
    [busy, lock] = useState(false),
    [preview, view] = useState(0);
  const body = useRef<HTMLTextAreaElement>(null),
    id = useRef(row?.id),
    queue = useRef(Promise.resolve()),
    version = useRef(0);
  const change = (k: string, x: string) => {
    set((old) => ({ ...old, [k]: x }));
  };
  const auto = !notice && !readonly && !row?.publish_at && !row?.archived;
  useEffect(() => {
    if (
      !auto ||
      !v.title.trim() ||
      busy ||
      Object.keys(v).every((k) => v[k] === (row?.data?.[k] || ""))
    )
      return;
    const seq = ++version.current;
    const timer = setTimeout(() => {
      queue.current = queue.current
        .then(async () => {
          if (seq !== version.current) return;
          const res = await call("newsSave", {
            id: id.current,
            action: "save",
            publish: null,
            data: v,
          });
          id.current = res.id;
          if (seq === version.current)
            msg(
              "Taslak kaydedildi · " + new Date().toLocaleTimeString("tr-TR"),
            );
        })
        .catch(() => msg("Otomatik kayıt başarısız. Tekrar kaydet."));
    }, 1600);
    return () => clearTimeout(timer);
  }, [auto, v, busy, call, row]);
  async function submit(mode: string) {
    if (busy) return;
    lock(true);
    msg("");
    try {
      version.current++;
      await queue.current;
      const send = mode === "send" || mode === "plan";
      const publish =
        mode === "plan" && date
          ? new Date(date).toISOString()
          : send
            ? new Date().toISOString()
            : null;
      if (!v.title.trim() || (send && !v.body.trim()))
        throw Error("Başlığı ve yayın içeriğini kontrol et.");
      if (mode === "plan" && (!date || Date.parse(date) <= Date.now()))
        throw Error("Gelecekteki bir başlangıç tarihi seç.");
      if (notice) {
        if (!id.current) id.current = crypto.randomUUID();
        const reason =
          send && v.audience === "all" && !owner
            ? prompt("Toplu bildirim gerekçesi")?.trim()
            : undefined;
        if (send && v.audience === "all" && !owner && !reason) return;
        done(
          await call("announce", {
            id: id.current,
            action: send ? "send" : "draft",
            publish,
            end: end ? new Date(end).toISOString() : null,
            data: v,
            reason,
          }),
        );
      } else
        done(
          await call("newsSave", {
            id: id.current,
            action: mode === "archive" ? "archive" : "save",
            publish,
            data: v,
          }),
        );
    } catch (e) {
      msg((e as Error).message);
    } finally {
      lock(false);
    }
  }
  const field = (k: string, name: string, type = "text") => (
    <label key={k}>
      {name}
      <input
        type={type}
        value={v[k] || ""}
        onChange={(e) => change(k, e.target.value)}
      />
    </label>
  );
  const choose = (k: string, name: string, items: string[]) => (
    <label>
      {name}
      <select value={v[k]} onChange={(e) => change(k, e.target.value)}>
        {items.map((x) => (
          <option key={x} value={x}>
            {audiences[x] || x}
          </option>
        ))}
      </select>
    </label>
  );
  const book = (k: string) => (
    <label>
      İlgili manga
      <select value={v[k]} onChange={(e) => change(k, e.target.value)}>
        <option value="">Seri seç</option>
        {books.map((b) => (
          <option key={b.id} value={b.id}>
            {b.data.title}
          </option>
        ))}
      </select>
    </label>
  );
  const image = notice ? "image" : "cover";
  const decorate = (left: string, right: string) => {
    const el = body.current;
    if (!el) return;
    const { selectionStart: i, selectionEnd: j } = el;
    let text = v.body.slice(i, j) || "Metin";
    if (right === "url") {
      const url = prompt("HTTPS bağlantısı");
      if (!url || !/^https:\/\/[^\s()]+$/i.test(url)) return;
      right = "](" + url + ")";
      if (left === "![" && i === j) text = "Görsel";
    }
    change("body", v.body.slice(0, i) + left + text + right + v.body.slice(j));
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(i + left.length, i + left.length + text.length);
    });
  };
  return (
    <>
      <h3>
        {notice ? "Duyuru" : "Haber"}{" "}
        {readonly ? "önizlemesi" : "düzenleyicisi"}
      </h3>
      <fieldset disabled={busy || readonly}>
        <div className="desk-grid">
          {field("title", "Başlık")}
          {notice
            ? choose("type", "Duyuru türü", noticeTypes)
            : choose("category", "Kategori", newsTypes)}
          {field(image, "Görsel bağlantısı", "url")}
          <label>
            Görsel yükle · en çok 4 MB
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp,image/avif"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                lock(true);
                try {
                  if (file.size > 4194304) throw Error();
                  const r = await fetch("/api/desk/image", {
                    method: "POST",
                    body: file,
                  });
                  if (!r.ok) throw Error();
                  change(image, (await r.json()).url);
                  msg("Görsel yüklendi.");
                } catch {
                  msg("Görselin türünü ve boyutunu kontrol et.");
                } finally {
                  lock(false);
                }
              }}
            />
          </label>
          {notice ? (
            <>
              {field("button", "Buton metni")}
              {field("link", "Yönlendirme bağlantısı", "url")}
              {choose("audience", "Hedef kitle", Object.keys(audiences))}
              {v.audience === "member"
                ? field("recipient", "Kullanıcı adı veya ID")
                : ["favorites", "following"].includes(v.audience)
                  ? book("recipient")
                  : null}
            </>
          ) : (
            <>
              {field("description", "Kısa açıklama")}
              {field("tags", "Etiketler")}
              {field("source", "Kaynak bağlantısı", "url")}
              {book("related")}
              {field("seoTitle", "SEO başlığı")}
              {field("seoDescription", "SEO açıklaması")}
            </>
          )}
        </div>
        {!notice && (
          <div className="desk-line">
            {(
              [
                ["**", "**", Bold, "Kalın"],
                ["*", "*", Italic, "İtalik"],
                ["\n## ", "\n", Heading, "Başlık"],
                ["\n- ", "", List, "Liste"],
                ["[", "url", Link2, "Bağlantı"],
                ["![", "url", ImageIcon, "Görsel"],
              ] as const
            ).map(([l, r, Icon, name]) => (
              <button
                key={name}
                title={name}
                aria-label={name}
                onClick={() => decorate(l, r)}
              >
                <Icon size={17} />
              </button>
            ))}
          </div>
        )}
        <label>
          {notice ? "Açıklama" : "İçerik"}
          <textarea
            rows={notice ? 4 : 10}
            maxLength={notice ? 3000 : 60000}
            ref={body}
            value={v.body}
            onChange={(e) => change("body", e.target.value)}
          />
        </label>
        <div className="desk-grid">
          <label>
            Yayın başlangıcı
            <input
              type="datetime-local"
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </label>
          {notice && (
            <label>
              Bitiş
              <input
                type="datetime-local"
                value={end}
                onChange={(e) => setEnd(e.target.value)}
              />
            </label>
          )}
        </div>
      </fieldset>
      <div className="desk-line">
        {[390, 860].map((size, i) => (
          <button
            key={size}
            aria-pressed={preview === size}
            onClick={() => view(preview === size ? 0 : size)}
          >
            {i ? <Monitor size={17} /> : <Smartphone size={17} />}
            {i ? "Masaüstü" : "Mobil"} önizleme
          </button>
        ))}
      </div>
      {(preview > 0 || readonly) && (
        <article
          className="desk-card"
          style={{ maxWidth: preview || 860, margin: "auto" }}
        >
          {v[image] && (
            <img
              alt=""
              style={{ width: "100%", maxHeight: 320, objectFit: "contain" }}
              src={art(v[image])}
            />
          )}
          <small>{v.type || v.category}</small>
          <h2>{v.title}</h2>
          <p>{v.description}</p>
          {notice ? <p>{v.body}</p> : <Markdown skipHtml>{v.body}</Markdown>}
          {v.link?.startsWith("https://") && (
            <a href={v.link} target="_blank" rel="noreferrer">
              {v.button || "Aç"}
            </a>
          )}
        </article>
      )}
      <output>{status}</output>
      {!readonly && (
        <div className="desk-line">
          <button disabled={busy} onClick={() => submit("draft")}>
            Taslak kaydet
          </button>
          {!notice && row && (
            <button disabled={busy} onClick={() => submit("archive")}>
              Arşivle
            </button>
          )}
          <button disabled={busy} onClick={() => submit("plan")}>
            Planla
          </button>
          <button
            className="primary"
            disabled={busy}
            onClick={() => submit("send")}
          >
            {notice
              ? v.audience === "all" && !owner
                ? "Onaya gönder"
                : "Şimdi gönder"
              : "Yayımla"}
          </button>
        </div>
      )}
    </>
  );
}
