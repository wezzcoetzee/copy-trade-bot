import { NextRequest, NextResponse } from "next/server";
import { ZodError } from "zod";
import { prisma } from "@/lib/prisma";
import { getBotManager } from "@/src/bot/bot-manager";
import { encrypt } from "@/src/lib/encryption";
import { ErrorHandler } from "@/src/common/error-handler";
import { botUpdateSchema } from "@/src/lib/schemas/bot";

type Params = { params: Promise<{ id: string }> };

export async function GET(
  _request: NextRequest,
  { params }: Params
): Promise<NextResponse> {
  try {
    const { id } = await params;
    const bot = await prisma.bot.findUnique({
      where: { id },
      select: {
        id: true,
        name: true,
        copyWalletAddress: true,
        tradeMultiplier: true,
        debounceMs: true,
        enableTrading: true,
        discordWebhookUrl: true,
        enableDiscord: true,
        enabled: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    if (!bot) {
      return NextResponse.json({ error: "Bot not found" }, { status: 404 });
    }

    const manager = getBotManager();
    const runtime = manager.getRuntime(bot.id);
    const botWalletAddress = runtime?.configService.getBotWalletAddress() ?? "";

    return NextResponse.json({ ...bot, running: manager.isRunning(bot.id), botWalletAddress });
  } catch (error) {
    return NextResponse.json(
      { error: ErrorHandler.safeMessage(error) },
      { status: 500 }
    );
  }
}

export async function PUT(
  request: NextRequest,
  { params }: Params
): Promise<NextResponse> {
  try {
    const { id } = await params;
    const body = await request.json();

    const parsed = botUpdateSchema.parse(body);

    const existing = await prisma.bot.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Bot not found" }, { status: 404 });
    }

    const { privateKey, ...rest } = parsed;
    const updateData: Record<string, unknown> = { ...rest };

    if (parsed.discordWebhookUrl !== undefined) {
      updateData.discordWebhookUrl = parsed.discordWebhookUrl || null;
    }

    if (privateKey) {
      updateData.encryptedPrivateKey = encrypt(privateKey);
    }

    const bot = await prisma.bot.update({
      where: { id },
      data: updateData,
      select: {
        id: true,
        name: true,
        copyWalletAddress: true,
        tradeMultiplier: true,
        debounceMs: true,
        enableTrading: true,
        discordWebhookUrl: true,
        enableDiscord: true,
        enabled: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    const manager = getBotManager();
    const needsRestart = privateKey || parsed.copyWalletAddress !== undefined;

    if (manager.isRunning(id)) {
      if (needsRestart) {
        await manager.restartBot(id);
      } else {
        const runtime = manager.getRuntime(id);
        await runtime?.configService.reload();
      }
    }

    return NextResponse.json({ ...bot, running: manager.isRunning(id) });
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json({ error: error.issues }, { status: 400 });
    }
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

    const existing = await prisma.bot.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Bot not found" }, { status: 404 });
    }

    const manager = getBotManager();
    if (manager.isRunning(id)) {
      await manager.stopBot(id);
    }

    await prisma.notification.deleteMany({ where: { botId: id } });
    await prisma.trade.deleteMany({ where: { botId: id } });
    await prisma.bot.delete({ where: { id } });

    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json(
      { error: ErrorHandler.safeMessage(error) },
      { status: 500 }
    );
  }
}
