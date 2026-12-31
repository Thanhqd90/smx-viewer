// Keys are stored as KeyboardEvent.code, so they follow the physical key
// whatever the keyboard language.
export type KeyMaps = Record<string, string[]>;

const DEFAULT_KEYS: Record<number, readonly string[]> = {
  5: ["KeyD", "KeyF", "KeyG", "KeyJ", "KeyK"],
  6: ["KeyS", "KeyD", "KeyF", "KeyJ", "KeyK", "KeyL"],
  10: [
    "KeyQ",
    "KeyW",
    "KeyE",
    "KeyR",
    "KeyT",
    "KeyY",
    "KeyU",
    "KeyI",
    "KeyO",
    "KeyP",
  ],
};

const KEY_LABELS: Record<string, string> = {
  ArrowLeft: "←",
  ArrowRight: "→",
  ArrowUp: "↑",
  ArrowDown: "↓",
  Semicolon: ";",
  Quote: "'",
  Comma: ",",
  Period: ".",
  Slash: "/",
  Backslash: "\\",
  BracketLeft: "[",
  BracketRight: "]",
  Minus: "-",
  Equal: "=",
  Backquote: "`",
  ShiftLeft: "L Shift",
  ShiftRight: "R Shift",
};

export function getDefaultKeys(tracks: number): string[] {
  return [...(DEFAULT_KEYS[tracks] ?? DEFAULT_KEYS[10].slice(0, tracks))];
}

export function getKeysForMode(
  keyMaps: KeyMaps,
  mode: string,
  tracks: number,
): string[] {
  const keys = keyMaps[mode];

  return keys?.length === tracks ? keys : getDefaultKeys(tracks);
}

export function formatKeyCode(code: string | undefined): string {
  if (!code) {
    return "–";
  }

  return (
    KEY_LABELS[code] ??
    code.replace(/^(Key|Digit)/, "").replace(/^Numpad/, "Num ")
  );
}

export function isMappableKey(code: string): boolean {
  return (
    code !== "" && !/^(Escape|Tab|F\d+|Control|Alt|Meta|CapsLock)/.test(code)
  );
}

// A key already used by another lane swaps places, so no lane loses its key.
export function assignKey(
  keys: string[],
  lane: number,
  code: string,
): string[] {
  const next = [...keys];
  const usedBy = next.indexOf(code);

  if (usedBy !== -1) {
    next[usedBy] = next[lane];
  }

  next[lane] = code;
  return next;
}

export function parseStoredKeyMaps(value: string | null): KeyMaps {
  try {
    const parsed: unknown = JSON.parse(value ?? "{}");

    if (typeof parsed !== "object" || parsed === null) {
      return {};
    }

    return Object.fromEntries(
      Object.entries(parsed).filter(
        ([, keys]) =>
          Array.isArray(keys) &&
          keys.every((key) => typeof key === "string" && isMappableKey(key)) &&
          new Set(keys).size === keys.length,
      ),
    );
  } catch {
    return {};
  }
}
