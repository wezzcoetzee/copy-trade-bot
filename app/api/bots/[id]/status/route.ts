import { NextRequest, NextResponse } from "next/server";
import { getBotManager } from "@/src/bot/bot-manager";

type Params = { params: Promise<{ id: string }> };

export async function GET(
  _request: NextRequest,
  { params }: Params
): Promise<NextResponse> {
  const { id } = await params;
  return NextResponse.json({ running: getBotManager().isRunning(id) });
}
