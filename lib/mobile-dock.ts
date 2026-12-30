// Two thresholds keep small scroll changes from repeatedly toggling the dock.
export function dockCollapsed(scrollY: number, previous: boolean): boolean {
  const y = Math.max(0, scrollY);
  if (y <= 8) return false;
  if (y >= 32) return true;
  return previous;
}

// Only a focused text-entry control AND a substantial viewport reduction
// count as a keyboard. Browser toolbars and pinch zoom alone do not count.
export function dockKeyboardOpen(focused: boolean, baseline: number, height: number, scale: number): boolean {
  // Normalize by visual viewport scale: magnification by itself should
  // not look like lost screen space, including Safari focus auto-zoom.
  return focused && baseline - height * Math.max(1, scale) >= 140;
}

export function dockActivePage(page: string): string {
  return ["manga", "turler", "populer", "yeni-bolumler"].includes(page) ? "mangalar" : page;
}
