"use client";

import { useActiveBot } from "@/hooks/use-active-bot";

export function BotStatusIndicator() {
  const { activeBot } = useActiveBot();

  if (!activeBot) return null;

  return (
    <div className="flex items-center gap-2">
      <span className="text-xs text-muted-foreground font-mono">
        {activeBot.name}
      </span>
      <div className="flex items-center gap-1.5">
        <div
          className={`h-1.5 w-1.5 rounded-full ${
            activeBot.running ? "bg-success" : "bg-destructive"
          }`}
        />
        <span className="text-[11px] text-muted-foreground">
          {activeBot.running ? "Running" : "Stopped"}
        </span>
      </div>
    </div>
  );
}
