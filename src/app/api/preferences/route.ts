import { reader } from "@/lib/reader";
import { NextRequest, NextResponse } from "next/server";
import { repository } from "@/lib/storage/sqlite-repository";
import { Preference } from "@/lib/domain/types";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const readerId = await reader(request);
  if (typeof readerId !== "string") return readerId;
  const prefs = await repository.getPreferences(readerId);
  return NextResponse.json(prefs);
}

export async function PUT(request: NextRequest) {
  const readerId = await reader(request);
  if (typeof readerId !== "string") return readerId;
  try {
    const body = await request.json();
    const existing = await repository.getPreferences(readerId);

    const updated: Preference = {
      id: existing?.id || "pref_" + readerId,
      readerId,
      allowTopics: body.allowTopics ?? existing?.allowTopics ?? [],
      blockTopics: body.blockTopics ?? existing?.blockTopics ?? [],
      preferredSources: body.preferredSources ?? existing?.preferredSources ?? [],
      blockedSources: body.blockedSources ?? existing?.blockedSources ?? [],
      pauseLearning: Boolean(body.pauseLearning ?? existing?.pauseLearning ?? false),
      updatedAt: new Date().toISOString(),
    };

    await repository.savePreferences(updated);
    return NextResponse.json({ success: true, preferences: updated });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
