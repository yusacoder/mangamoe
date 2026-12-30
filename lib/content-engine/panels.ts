// Read only the anonymous reader's public, ordered image list. Never infer file names.
export function pageList(html: string, label: string) {
  const text = html.replaceAll('\\"', '"');
  const decision = /"chapterNumber":([\d.]+),"isAccessDenied":false/.exec(text);
  if (
    !decision ||
    Number(decision[1]) !== Number(label.replace("-", ".")) ||
    !/"accessDecision":\{"canRead":true,"isPurchased":false,"accessType":"(?:full|allowed)"/.test(
      text,
    ) ||
    !text.includes('"isLocked":false') ||
    text.includes('"canRead":false') ||
    text.includes('"isLocked":true')
  )
    throw Error("access");
  const match =
    /"readerContent":\{"readerContentKind":"images","imageUrls":(\[[^\]]{1,200000}\]),"totalPages":(\d+)\}/.exec(
      text,
    );
  if (!match) throw Error("manifest");
  const urls: string[] = JSON.parse(match[1]);
  if (
    !urls.length ||
    urls.length > 500 ||
    urls.length !== Number(match[2]) ||
    new Set(urls).size !== urls.length
  )
    throw Error("count");
  const root = String(urls[0]).split("/").slice(0, -1).join("/") + "/";
  if (
    !urls.every(
      (u) =>
        typeof u === "string" &&
        u.startsWith(root) &&
        /^https:\/\/cdn\.toontaku\.com\/(?:series\/[\w-]+\/[\w.-]+|manga\/[\w-]+\/chapter\/[\w-]+)\/[\w-]+\.(?:jpg|jpeg|webp|png|avif)$/i.test(
          u,
        ) &&
        !u.includes("/../") &&
        !u.includes("/./"),
    )
  )
    throw Error("host");
  return urls;
}
