// Accepts seconds ("45", "45.5") or minutes and seconds ("1:30").
export function parseStartTime(value: string | string[] | undefined): number {
  const text = (Array.isArray(value) ? value[0] : value)?.trim() ?? "";
  const match = /^(?:(\d{1,3}):)?(\d{1,5}(?:\.\d+)?)$/.exec(text);

  if (!match) {
    return 0;
  }

  return Number(match[1] ?? 0) * 60 + Number(match[2]);
}

export function buildShareUrl(
  origin: string,
  displayId: string,
  seconds: number,
): string {
  const url = new URL(`/edit/${encodeURIComponent(displayId)}`, origin);
  // Round down so the link never starts after the moment being shared.
  const time = Math.floor(seconds * 10 + 0.001) / 10;

  if (time > 0) {
    url.searchParams.set("t", String(time));
  }

  return url.toString();
}
