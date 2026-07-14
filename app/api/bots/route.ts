import { NextRequest, NextResponse } from "next/server";
import { ZodError } from "zod";
import { prisma } from "@/lib/prisma";
import { getBotManager } from "@/src/bot/bot-manager";
import { encrypt } from "@/src/lib/encryption";
import { ErrorHandler } from "@/src/common/error-handler";
import { botSchema } from "@/src/lib/schemas/bot";
import { createLogger } from "@/src/bot/logger";

const logger = createLogger({ component: "BotsAPI" });

export async function GET(): Promise<NextResponse> {
  try {
    const bots = await prisma.bot.findMany({
      orderBy: { createdAt: "asc" },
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
    const botsWithStatus = bots.map((bot) => ({
      ...bot,
      running: manager.isRunning(bot.id),
    }));

    return NextResponse.json(botsWithStatus);
  } catch (error) {
    return NextResponse.json(
      { error: ErrorHandler.safeMessage(error) },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  try {
    const raw = await request.json();
    const parsed = botSchema.parse(raw);

    const botCount = await prisma.bot.count();
    if (botCount >= 5) {
      return NextResponse.json(
        { error: "Maximum of 5 bots allowed" },
        { status: 400 }
      );
    }

    const encryptedPrivateKey = encrypt(parsed.privateKey);

    const bot = await prisma.bot.create({
      data: {
        name: parsed.name,
        encryptedPrivateKey,
        copyWalletAddress: parsed.copyWalletAddress,
        tradeMultiplier: parsed.tradeMultiplier,
        debounceMs: parsed.debounceMs,
        enableTrading: parsed.enableTrading,
        discordWebhookUrl: parsed.discordWebhookUrl || null,
        enableDiscord: parsed.enableDiscord,
        enabled: true,
      },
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

    let running = false;
    let warning: string | undefined;

    if (bot.enabled) {
      try {
        await getBotManager().startBot(bot.id);
        running = true;
      } catch (startError) {
        logger.error("Failed to auto-start bot", startError, { botId: bot.id });
        warning = "Bot created successfully but failed to auto-start. Please try starting it manually.";
      }
    }

    return NextResponse.json(
      {
        ...bot,
        running,
        ...(warning && { warning }),
      },
      { status: 201 }
    );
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
