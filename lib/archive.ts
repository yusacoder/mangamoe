import { ZipReader, BlobReader } from "@zip.js/zip.js";
export const ext = /\.(jpe?g|webp|png|avif)$/i,
  max = 33554432;
export async function unpack(file: File) {
  if (!/\.zip$/i.test(file.name)) return [file];
  if (file.size > 300 * 1024 ** 2) throw Error();
  const zip = new ZipReader(new BlobReader(file), { useWebWorkers: false });
  const files: File[] = [];
  let total = 0;
  try {
    for (const e of await zip.getEntries()) {
      if (e.directory || !ext.test(e.filename)) continue;
      total += e.uncompressedSize;
      if (
        files.length >= 500 ||
        e.encrypted ||
        e.uncompressedSize > max ||
        total > 300 * 1024 ** 2 ||
        e.uncompressedSize > 100 * Math.max(1, e.compressedSize) ||
        /(^\/|\\|\.\.)/.test(e.filename)
      )
        throw Error();
      const parts: BlobPart[] = [];
      let count = 0;
      await e.getData(
        new WritableStream<Uint8Array>({
          write(b) {
            count += b.length;
            if (count > e.uncompressedSize || count > max) throw Error();
            parts.push(new Uint8Array(b));
          },
        }),
        { checkSignature: true },
      );
      const name = e.filename.split("/").at(-1)!;
      files.push(
        new File(parts, name, {
          type:
            "image/" +
            name.split(".").at(-1)!.toLowerCase().replace("jpg", "jpeg"),
          lastModified: file.lastModified,
        }),
      );
    }
    return files;
  } finally {
    await zip.close();
  }
}

export const orderFiles = (a: File, b: File) =>
  a.name.localeCompare(b.name, "tr", { numeric: true });
