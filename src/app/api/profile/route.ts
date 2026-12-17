import { reader } from "@/lib/reader";
import { NextRequest, NextResponse } from "next/server";
import { repository } from "@/lib/storage/sqlite-repository";
import { recomputeInterestProfile, createBaselineProfile } from "@/lib/ranking/adaptation";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const readerId = await reader(request);
  if (typeof readerId !== "string") return readerId;
  try {
    const profile = await repository.getLatestProfile(readerId);
    if (!profile) {
      const baseline = createBaselineProfile(readerId);
      return NextResponse.json({
        version: baseline.version,
        weights: baseline.topicWeights,
        topicWeights: baseline.topicWeights,
        sourceAffinities: baseline.sourceAffinities,
        confidenceScore: baseline.confidenceScore,
        explorationFactor: baseline.explorationFactor,
        updatedAt: baseline.updatedAt,
      });
    }

    return NextResponse.json({
      version: profile.version,
      weights: profile.topicWeights,
      topicWeights: profile.topicWeights,
      sourceAffinities: profile.sourceAffinities,
      confidenceScore: profile.confidenceScore,
      explorationFactor: profile.explorationFactor,
      updatedAt: profile.updatedAt,
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const readerId = await reader(request);
  if (typeof readerId !== "string") return readerId;
  try {
    const updatedProfile = await recomputeInterestProfile(readerId);

    return NextResponse.json({
      success: true,
      profile: updatedProfile,
      version: updatedProfile.version,
      weights: updatedProfile.topicWeights,
      topicWeights: updatedProfile.topicWeights,
      sourceAffinities: updatedProfile.sourceAffinities,
      confidenceScore: updatedProfile.confidenceScore,
      updatedAt: updatedProfile.updatedAt,
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
