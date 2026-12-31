import type { Metadata } from "next";

import EditViewer from "@/components/viewer/EditViewer";
import { parseStartTime } from "@/lib/smx/shareLink";
import { getEditByDisplayId, getSongById } from "@/lib/smx573/api";
import { buildEditMetadata } from "@/lib/smx573/editMetadata";

interface EditPageProps {
  params: Promise<{
    displayId: string;
  }>;
  searchParams: Promise<{
    t?: string | string[];
  }>;
}

export async function generateMetadata({
  params,
}: EditPageProps): Promise<Metadata> {
  const { displayId } = await params;

  try {
    const edit = await getEditByDisplayId(displayId.toUpperCase());

    if (!edit) {
      return { title: "Edit not found" };
    }

    // A missing song only costs the title; the rest is still useful.
    const song = await getSongById(edit.song_id).catch(() => null);

    return buildEditMetadata(edit, song);
  } catch (error) {
    console.error("Failed to load edit metadata", error);
    return {};
  }
}

export default async function EditPage({
  params,
  searchParams,
}: EditPageProps) {
  const { displayId } = await params;
  const { t } = await searchParams;

  return (
    <EditViewer
      key={displayId}
      displayId={displayId}
      startTime={parseStartTime(t)}
    />
  );
}
