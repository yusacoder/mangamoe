import Markdown from "react-markdown";
import { art, safeUrl, type Item, type Person } from "@/lib/model";
import Link from "next/link";
export default function Article({
  item,
  author,
}: {
  item: Item;
  author?: Person;
}) {
  const d = item.data;
  return (
    <article className="featureText"><Link href="/haberler">← Haberler</Link><br/>
      <small>{d.category}</small>
      <h1>{d.title}</h1>
      <p>{d.description}</p>
      <div className="row">
        {author && (
          <Link href={"/profil/" + author.username}>@{author.username}</Link>
        )}
        {item.publish_at &&
          new Date(item.publish_at).toLocaleDateString("tr-TR")}{" "}
        · {Math.ceil((d.body || "").split(/\s+/).length / 200)} dk{" "}
        {item.views !== undefined && " · " + item.views + " görüntüleme"}
      </div>
      <img src={art(d.cover)} alt="" />
      <Markdown skipHtml>{d.body}</Markdown>
      <p>{d.tags}</p>
      {safeUrl(d.source) && (
        <a href={d.source} rel="noreferrer">
          Kaynak ↗
        </a>
      )}
    </article>
  );
}
