"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import { useActiveBot } from "@/hooks/use-active-bot";
import { botSchema } from "@/src/lib/schemas/bot";

type CreateBotFormData = z.infer<typeof botSchema>;

export default function NewBotPage() {
  const router = useRouter();
  const { refetchBots, setActiveBotId } = useActiveBot();
  const [submitting, setSubmitting] = useState(false);

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    formState: { errors },
  } = useForm<CreateBotFormData>({
    resolver: zodResolver(botSchema),
    defaultValues: {
      name: "",
      privateKey: "",
      copyWalletAddress: "",
      tradeMultiplier: 1,
      debounceMs: 5000,
      enableTrading: true,
      discordWebhookUrl: "",
      enableDiscord: false,
    },
  });

  const enableTrading = watch("enableTrading");
  const enableDiscord = watch("enableDiscord");

  const onSubmit = async (data: CreateBotFormData) => {
    setSubmitting(true);
    try {
      const response = await fetch("/api/bots", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });

      if (response.ok) {
        const bot = await response.json();
        toast.success(`Bot "${bot.name}" created`);
        await refetchBots();
        setActiveBotId(bot.id);
        router.push("/dashboard");
      } else {
        const err = await response.json();
        toast.error(err.error || "Failed to create bot");
      }
    } catch {
      toast.error("Failed to create bot");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">Create Bot</h1>

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <Card>
          <CardHeader>
            <CardTitle>Bot Configuration</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="name">Name</Label>
              <Input id="name" {...register("name")} placeholder="My Bot" />
              {errors.name && (
                <p className="text-xs text-destructive">{errors.name.message}</p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="privateKey">Private Key</Label>
              <Input
                id="privateKey"
                type="password"
                {...register("privateKey")}
                placeholder="0x..."
              />
              <p className="text-xs text-muted-foreground">
                Encrypted before storage. Never displayed after creation.
              </p>
              {errors.privateKey && (
                <p className="text-xs text-destructive">{errors.privateKey.message}</p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="copyWalletAddress">Copy Wallet Address</Label>
              <Input
                id="copyWalletAddress"
                {...register("copyWalletAddress")}
                placeholder="0x..."
              />
              {errors.copyWalletAddress && (
                <p className="text-xs text-destructive">{errors.copyWalletAddress.message}</p>
              )}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Trading Parameters</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between">
              <Label htmlFor="enableTrading">Enable Trading</Label>
              <Switch
                id="enableTrading"
                checked={enableTrading}
                onCheckedChange={(v) => setValue("enableTrading", v)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="tradeMultiplier">Trade Multiplier</Label>
              <Input
                id="tradeMultiplier"
                type="number"
                step="0.01"
                {...register("tradeMultiplier", { valueAsNumber: true })}
              />
              {errors.tradeMultiplier && (
                <p className="text-xs text-destructive">{errors.tradeMultiplier.message}</p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="debounceMs">Debounce (ms)</Label>
              <Input
                id="debounceMs"
                type="number"
                {...register("debounceMs", { valueAsNumber: true })}
              />
              {errors.debounceMs && (
                <p className="text-xs text-destructive">{errors.debounceMs.message}</p>
              )}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Discord Notifications</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between">
              <Label htmlFor="enableDiscord">Enable Discord</Label>
              <Switch
                id="enableDiscord"
                checked={enableDiscord}
                onCheckedChange={(v) => setValue("enableDiscord", v)}
              />
            </div>

            {enableDiscord && (
              <div className="space-y-2">
                <Label htmlFor="discordWebhookUrl">Webhook URL</Label>
                <Input
                  id="discordWebhookUrl"
                  {...register("discordWebhookUrl")}
                  placeholder="https://discord.com/api/webhooks/..."
                />
              </div>
            )}
          </CardContent>
        </Card>

        <Button type="submit" className="w-full" disabled={submitting}>
          {submitting ? "Creating..." : "Create Bot"}
        </Button>
      </form>
    </div>
  );
}
