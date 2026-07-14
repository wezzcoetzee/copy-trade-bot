import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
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

    const [notifications, total] = await Promise.all([
      prisma.notification.findMany({
        where: { botId: id },
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.notification.count({ where: { botId: id } }),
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
    await prisma.notification.deleteMany({ where: { botId: id } });
    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json(
      { error: ErrorHandler.safeMessage(error) },
      { status: 500 }
    );
  }
}
