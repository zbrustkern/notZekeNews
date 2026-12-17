import { reader } from "@/lib/reader";
import { NextRequest, NextResponse } from "next/server";
import { getSystemHealth } from "@/lib/ops/health";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const readerId = await reader(request, true);
  if (typeof readerId !== "string") return readerId;
  try {
    const health = await getSystemHealth();
    return NextResponse.json(health);
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
