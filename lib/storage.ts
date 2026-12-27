import { db, check } from "./server";
export interface PageStorage {
  sign(paths: string[], lifetime: number): Promise<string[]>;
  store(path: string, data: Buffer): Promise<void>;
}
export const pageStorage: PageStorage = {
  async sign(paths, lifetime) {
    if (!paths.length) return [];
    const links = check(
      await db().storage.from("moe-pages").createSignedUrls(paths, lifetime),
    );
    return links.map((link) => {
      if (!link.signedUrl) throw Error("media");
      return link.signedUrl;
    });
  },
  async store(path, data) {
    check(
      await db()
        .storage.from("moe-pages")
        .upload(path, data, {
          contentType: path.endsWith(".png") ? "image/png" : "image/webp",
          upsert: true,
        }),
    );
  },
};
