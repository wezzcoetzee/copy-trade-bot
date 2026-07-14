"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";

export interface BotSummary {
  id: string;
  name: string;
  copyWalletAddress: string;
  enabled: boolean;
  running: boolean;
  enableTrading: boolean;
}

interface ActiveBotContextValue {
  bots: BotSummary[];
  activeBot: BotSummary | null;
  setActiveBotId: (id: string) => void;
  loading: boolean;
  refetchBots: () => Promise<void>;
}

const ActiveBotContext = createContext<ActiveBotContextValue>({
  bots: [],
  activeBot: null,
  setActiveBotId: () => {},
  loading: true,
  refetchBots: async () => {},
});

const STORAGE_KEY = "active-bot-id";

export function ActiveBotProvider({ children }: { children: React.ReactNode }) {
  const [bots, setBots] = useState<BotSummary[]>([]);
  const [activeBotId, setActiveBotIdState] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchBots = useCallback(async () => {
    try {
      const res = await fetch("/api/bots");
      if (res.ok) {
        const data: BotSummary[] = await res.json();
        setBots(data);

        if (data.length > 0) {
          const stored = localStorage.getItem(STORAGE_KEY);
          const valid = data.find((b) => b.id === stored);
          if (!valid) {
            setActiveBotIdState(data[0].id);
            localStorage.setItem(STORAGE_KEY, data[0].id);
          } else if (!activeBotId) {
            setActiveBotIdState(stored);
          }
        }
      }
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, [activeBotId]);

  useEffect(() => {
    fetchBots();
    const interval = setInterval(fetchBots, 10000);
    return () => clearInterval(interval);
  }, [fetchBots]);

  const setActiveBotId = useCallback((id: string) => {
    setActiveBotIdState(id);
    localStorage.setItem(STORAGE_KEY, id);
  }, []);

  const activeBot = bots.find((b) => b.id === activeBotId) ?? null;

  return (
    <ActiveBotContext.Provider
      value={{ bots, activeBot, setActiveBotId, loading, refetchBots: fetchBots }}
    >
      {children}
    </ActiveBotContext.Provider>
  );
}

export function useActiveBot(): ActiveBotContextValue {
  return useContext(ActiveBotContext);
}

export function useActiveBotApiPrefix(): string {
  const { activeBot } = useActiveBot();
  return activeBot ? `/api/bots/${activeBot.id}` : "/api/bots/_none";
}
