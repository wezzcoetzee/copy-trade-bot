"use client";

import { useCallback, useState } from "react";
import { toast } from "sonner";
import { useActiveBot, useActiveBotApiPrefix } from "@/hooks/use-active-bot";
import { usePolledRequest } from "@/hooks/use-fetch";
import type { SettingsFormData } from "@/components/settings/settings-form-types";

type ConfigResponse = SettingsFormData & { botWalletAddress: string };

export function useSettings() {
  const [config, setConfig] = useState<ConfigResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const apiPrefix = useActiveBotApiPrefix();
  const { activeBot } = useActiveBot();

  const request = useCallback(async (): Promise<ConfigResponse | null> => {
    if (!activeBot) return null;

    try {
      const response = await fetch(`${apiPrefix}`);
      if (response.ok) {
        return await response.json();
      }
    } catch (error) {
      console.error("Failed to fetch config:", error);
      toast.error("Failed to load settings");
    }
    return null;
  }, [apiPrefix, activeBot]);

  const apply = useCallback((data: ConfigResponse | null) => {
    if (data) setConfig(data);
    setLoading(false);
  }, []);

  const fetchConfig = usePolledRequest(request, apply);

  const saveConfig = async (
    data: Partial<SettingsFormData>
  ): Promise<boolean> => {
    try {
      const response = await fetch(`${apiPrefix}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });

      if (response.ok) {
        toast.success("Settings saved");
        await fetchConfig();
        return true;
      }
      toast.error("Failed to save settings");
      return false;
    } catch (error) {
      console.error("Failed to save settings:", error);
      toast.error("Failed to save settings");
      return false;
    }
  };

  const restartBot = async (): Promise<boolean> => {
    try {
      const response = await fetch(`${apiPrefix}/restart`, { method: "POST" });
      if (response.ok) {
        toast.success("Bot restarted");
        return true;
      }
      toast.error("Failed to restart bot");
      return false;
    } catch (error) {
      console.error("Failed to restart bot:", error);
      toast.error("Failed to restart bot");
      return false;
    }
  };

  return { config, loading, saveConfig, restartBot };
}
