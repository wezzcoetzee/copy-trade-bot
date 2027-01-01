import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { toRowWindow } from "@/lib/pagination";
import { ErrorHandler } from "@/src/common/error-handler";

type Params = { params: Promise<{ id: string }> };

export async function GET(
  request: NextRequest,
  { params }: Params
): Promise<NextResponse> {
  try {
    const { id } = await params;
    const { searchParams } = new URL(request.url);

    const page = Math.max(1, Number(searchParams.get("page") ?? 1) || 1);
    const limit = Math.min(100, Math.max(1, Number(searchParams.get("limit") ?? 50) || 50));

    const forBot = db.orm.public.Notification.where({ botId: id });
    const window = toRowWindow(page, limit);

    const [notifications, { total }] = await Promise.all([
      forBot
        .orderBy((notification) => notification.createdAt.desc())
        .offset(window.offset)
        .limit(window.limit)
        .all(),
      forBot.aggregate((agg) => ({ total: agg.count() })),
    ]);

    return NextResponse.json({ notifications, total, page, limit });
  } catch (error) {
    return NextResponse.json(
      { error: ErrorHandler.safeMessage(error) },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: NextRequest,
  { params }: Params
): Promise<NextResponse> {
  try {
    const { id } = await params;
    await db.orm.public.Notification.where({ botId: id }).deleteAndCount();
    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json(
      { error: ErrorHandler.safeMessage(error) },
      { status: 500 }
    );
  }
}
