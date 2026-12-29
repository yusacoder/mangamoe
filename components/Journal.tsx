import { useState } from "react";
import Link from "next/link";
import { art, fold, type Item } from "@/lib/model";
import { artImage } from "@/lib/responsive-art";

function summary(value: string) {
  if (/^\s*(?:\{\s*"|\[\s*\{)/.test(value)) return "";
  return value
    .replace(/<[^>]*>/g, " ")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/(?:https?:\/\/|www\.)\S+/gi, "")
    .replace(/^\s*(?:#+|>|[-+*]|\d+\.)\s+/gm, "")
    .replace(/[*_`~]+/g, "")
    .replace(/&nbsp;|\s+/g, " ")
    .trim();
}
const dateFormat = new Intl.DateTimeFormat("tr-TR", {
  dateStyle: "long",
  timeZone: "Europe/Istanbul",
});
export function NewsCard({
  item,
  priority = false,
}: {
  item: Item;
  priority?: boolean;
}) {
  const d = item.data;
  const [failed, setFailed] = useState("");
  const src = d.cover && failed !== d.cover ? art(d.cover) : "";
  const date = item.publish_at || item.created_at;
  return (
    <Link prefetch={false} className="newsCard" href={"/haberler/" + item.id}>
      <div className="newsImage">
        {src && (
          <img
            {...artImage(src, "", "(max-width:599px) 95vw, 360px", 720, 405)}
            alt=""
            decoding="async"
            loading={priority ? "eager" : "lazy"}
            onError={() => setFailed(d.cover)}
          />
        )}
      </div>
      <div className="newsInfo">
        <small>{d.category}</small>
        <h3>{d.title}</h3>
        <p>{summary(d.description || d.body || "")}</p>
        <div className="newsMeta">
          <time dateTime={date}>
            {date && Number.isFinite(Date.parse(date))
              ? dateFormat.format(new Date(date))
              : ""}
          </time>
          <strong>Devamını oku ›</strong>
        </div>
      </div>
    </Link>
  );
}
export default function Journal({ news }: { news: Item[] }) {
  const [category, choose] = useState(""),
    [q, search] = useState("");
  const list = news
    .filter(
      (x) =>
        (!category || x.data.category === category) &&
        fold(x.data.title + " " + (x.data.description || "")).includes(fold(q)),
    )
    .sort((a, b) => (b.publish_at || "").localeCompare(a.publish_at || ""));
  const lead =
    list.find((x) => ["Evet", "true", "yes", "1"].includes(x.data.pin)) ||
    list[0];
  const popular = list
    .filter((x) => Number(x.views) > 0)
    .sort((a, b) => Number(b.views) - Number(a.views))
    .slice(0, 5);
  return (
    <section className="journal">
      <div className="row">
        <input
          type="search"
          placeholder="Haber ara"
          value={q}
          onChange={(e) => search(e.target.value)}
        />
        {[
          ...new Set(["", ...news.map((x) => x.data.category).filter(Boolean)]),
        ].map((c) => (
          <button
            key={c}
            className={"chip " + (category === c ? "selected" : "")}
            onClick={() => choose(c)}
          >
            {c || "Tümü"}
          </button>
        ))}
      </div>
      {lead ? (
        <div className="newsGrid">
          <NewsCard item={lead} key={lead.id} priority />
          {list
            .filter((x) => x !== lead)
            .map((x) => (
              <NewsCard key={x.id} item={x} />
            ))}
        </div>
      ) : (
        <p>Gösterilecek haber yok.</p>
      )}
      {popular.length > 1 && (
        <>
          <h2>En çok okunanlar</h2>
          {popular.map((x, i) => (
            <Link className="ranking" key={x.id} href={"/haberler/" + x.id}>
              <b>0{i + 1}</b>
              {x.data.title}
              <small>{x.views} okuma</small>
            </Link>
          ))}
        </>
      )}
    </section>
  );
}
