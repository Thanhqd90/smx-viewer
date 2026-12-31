import type { Metadata } from "next";

import type { Song573 } from "./api";
import type { EditChart573 } from "./types";

const STYLE_LABELS: Record<EditChart573["edit_style"], string> = {
  single: "Single",
  dual: "Dual",
  full: "Full",
};

export function buildEditMetadata(
  edit: EditChart573,
  song: Song573 | null,
): Metadata {
  const chart = `${STYLE_LABELS[edit.edit_style] ?? edit.edit_style} ${edit.meter}`;
  const title = `${song?.title ?? edit.edit_display_id} – ${chart} by ${edit.edit_author}`;
  const description = [
    song?.artist,
    `StepManiaX edit ${edit.edit_display_id}`,
    "Watch the chart with music in your browser.",
  ]
    .filter(Boolean)
    .join(" · ");

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      siteName: "SMX Edit Viewer",
      type: "website",
    },
  };
}
