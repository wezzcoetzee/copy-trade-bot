import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { ErrorHandler } from "@/src/common/error-handler";

type Params = { params: Promise<{ id: string }> };

const VALID_DISCORD_HOSTS = new Set(["discord.com", "discordapp.com"]);

function isValidDiscordWebhookUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      parsed.protocol === "https:" &&
      VALID_DISCORD_HOSTS.has(parsed.hostname) &&
      parsed.pathname.startsWith("/api/webhooks/")
    );
  } catch {
    return false;
  }
}

async function sendTestDiscord(webhookUrl: string): Promise<{ sent: boolean; success: boolean; statusCode?: number }> {
  const response = await fetch(webhookUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      content: "\u2705 **Test notification** \u2014 your Discord integration is working!",
    }),
  });

  if (!response.ok) {
    return { sent: true, success: false, statusCode: response.status };
  }

  return { sent: true, success: true };
}

export async function POST(
  _request: NextRequest,
  { params }: Params
): Promise<NextResponse> {
  try {
    const { id } = await params;
    const bot = await prisma.bot.findUnique({ where: { id } });

    if (!bot) {
      return NextResponse.json({ error: "Bot not found" }, { status: 404 });
    }

    const webhookUrl = bot.discordWebhookUrl?.trim() ?? "";

    if (!webhookUrl) {
      return NextResponse.json(
        { error: "No Discord webhook URL configured" },
        { status: 400 }
      );
    }

    if (!isValidDiscordWebhookUrl(webhookUrl)) {
      return NextResponse.json(
        { error: "Invalid Discord webhook URL" },
        { status: 400 }
      );
    }

    const discord = await sendTestDiscord(webhookUrl);
    return NextResponse.json({ discord });
  } catch (error) {
    return NextResponse.json(
      { error: ErrorHandler.safeMessage(error) },
      { status: 500 }
    );
  }
}
