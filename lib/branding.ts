// Keep the live purple artwork but give browsers a fresh cache identity.
export const BRAND_VERSION = "violet-2";
export const brandLogo = "/moe-logo.svg?v=" + BRAND_VERSION;
export const brandIcon = (size: 32 | 180 | 192 | 512) => `/icon-${size}.png?v=${BRAND_VERSION}`;
export function versionBrandAsset(url: string): string {
  // Do not touch custom logo URLs, uploaded artwork, or unrelated assets.
  return /^\/(?:moe-logo\.(?:svg|png|jpg|webp)|icon-(?:32|180|192|512)\.png)$/.test(url)
    ? url + "?v=" + BRAND_VERSION
    : url;
}
