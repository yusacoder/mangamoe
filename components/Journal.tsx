import { useState } from "react";
import Link from "next/link";
import { art, fold, type Item, type Person } from "@/lib/model";
export default function Journal({
  news,
  people,
}: {
  news: Item[];
  people: Person[];
}) {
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
  function story(x: Item) {
    const d = x.data,
      author = people.find((p) => p.id === x.author);
    return (
      <Link
        key={x.id}
        className={x === lead ? "leadStory" : "story"}
        href={"/haberler/" + x.id}
      >
        <img
          src={art(d.cover)}
          alt=""
          loading={x === lead ? "eager" : "lazy"}
        />
        <div>
          <small>{d.category}</small>
          <h2>{d.title}</h2>
          <p>{d.description || d.body?.slice(0, 135)}</p>
          <span>
            {author && "@" + author.username + " · "}
            {x.publish_at &&
              new Date(x.publish_at).toLocaleDateString("tr-TR", {
                dateStyle: "long",
                timeZone: "Europe/Istanbul",
              })}{" "}
            · {Math.ceil((d.body || "").split(/\s+/).length / 200)} dk
          </span>
        </div>
      </Link>
    );
  }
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
      {lead ? story(lead) : <p>Gösterilecek haber yok.</p>}
      {list.length > 1 && (
        <>
          <h2>Son yayınlananlar</h2>
          <div className="storyGrid">
            {list.filter((x) => x !== lead).map(story)}
          </div>
        </>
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
