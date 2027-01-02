import { content } from "@/lib/server";
import { makeSitemap } from "@/lib/seo";
export const dynamic = "force-dynamic";
export default async function sitemap() {
  return makeSitemap(await content());
}
