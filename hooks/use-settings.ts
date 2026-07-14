"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { useActiveBot, useActiveBotApiPrefix } from "@/hooks/use-active-bot";
import type { SettingsFormData } from "@/components/settings/settings-form-types";

type ConfigResponse = SettingsFormData & { botWalletAddress: string };

export function useSettings() {
  const [config, setConfig] = useState<ConfigResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const apiPrefix = useActiveBotApiPrefix();
  const { activeBot } = useActiveBot();

  const fetchConfig = useCallback(async () => {
    if (!activeBot) {
      setLoading(false);
      return;
    }

    try {
      const response = await fetch(`${apiPrefix}`);
      if (response.ok) {
        const data = await response.json();
        setConfig(data);
      }
    } catch (error) {
      console.error("Failed to fetch config:", error);
      toast.error("Failed to load settings");
    } finally {
      setLoading(false);
    }
  }, [apiPrefix, activeBot]);

  useEffect(() => {
    fetchConfig();
  }, [fetchConfig]);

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
