import { content } from "@/lib/server";
import { link } from "@/lib/model";
export const dynamic = "force-dynamic";
export default async function sitemap() {
  return [
    "/",
    "/mangalar",
    "/turler",
    "/haberler",
    "/hakkimizda",
    ...(await content()).filter((x) => x.kind !== "magaza").map(link),
  ].map((path) => ({ url: "https://mangamoe.net" + path }));
}
