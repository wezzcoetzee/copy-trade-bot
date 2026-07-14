"use client";

import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { toast } from "sonner";
import { RotateCw, Save, Send } from "lucide-react";
import { DiscordConfigCard } from "@/components/settings/discord-config-card";
import { useSettings } from "@/hooks/use-settings";
import { useActiveBotApiPrefix } from "@/hooks/use-active-bot";
import { notificationsSchema, type NotificationsFormData } from "@/components/settings/notifications-form-types";

export default function NotificationsSettingsPage() {
  const { config, loading, saveConfig, restartBot } = useSettings();
  const [testing, setTesting] = useState(false);
  const apiPrefix = useActiveBotApiPrefix();

  const sendTest = async () => {
    setTesting(true);
    try {
      const res = await fetch(`${apiPrefix}/notifications/test`, { method: "POST" });
      const data = await res.json();

      if (!res.ok) {
        toast.error(data.error ?? "Failed to send test notification");
        return;
      }

      if (!data.discord.sent) {
        toast.warning("No notification channels configured");
      } else if (data.discord.success) {
        toast.success("Discord ✓");
      } else {
        toast.error("Discord ✗");
      }
    } catch {
      toast.error("Failed to send test notification");
    } finally {
      setTesting(false);
    }
  };

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors, isDirty, isSubmitting },
  } = useForm<NotificationsFormData>({
    resolver: zodResolver(notificationsSchema),
    defaultValues: { enableDiscord: true, discordWebhookUrl: "" },
  });

  const enableDiscord = watch("enableDiscord");

  useEffect(() => {
    if (config) {
      setValue("enableDiscord", config.enableDiscord);
      setValue("discordWebhookUrl", config.discordWebhookUrl);
    }
  }, [config, setValue]);

  const onSubmit = async (data: NotificationsFormData) => {
    await saveConfig(data);
  };

  if (loading) {
    return (
      <Card>
        <CardContent className="p-6 space-y-4">
          <div className="flex items-center gap-3">
            <Skeleton className="h-9 w-9 rounded-lg" />
            <div className="space-y-1">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-3 w-48" />
            </div>
          </div>
          <div className="ml-12 space-y-3">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)}>
      <div className="space-y-4">
        <Card>
          <CardContent className="p-6">
            <DiscordConfigCard register={register} errors={errors} enabled={enableDiscord} onToggle={(v) => setValue("enableDiscord", v, { shouldDirty: true })} />
          </CardContent>
        </Card>
      </div>

      <div className="sticky bottom-0 z-10 -mx-4 sm:-mx-6 mt-6 border-t border-border/50 bg-background/80 px-4 sm:px-6 py-4 backdrop-blur-sm">
        <div className="flex items-center justify-between">
          <p className="text-xs text-muted-foreground">
            {isDirty ? "You have unsaved changes" : "All changes saved"}
          </p>
          <div className="flex items-center gap-3">
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button type="button" variant="outline" size="sm">
                  <RotateCw className="mr-2 h-3.5 w-3.5" />
                  Restart Bot
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Restart bot?</AlertDialogTitle>
                  <AlertDialogDescription>
                    This will restart the bot with the current configuration.
                    Active trades will not be affected.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction onClick={restartBot}>
                    Restart
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>

            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={testing}
              onClick={sendTest}
            >
              <Send className="mr-2 h-3.5 w-3.5" />
              {testing ? "Sending..." : "Send Test"}
            </Button>

            <Button type="submit" size="sm" disabled={isSubmitting}>
              <Save className="mr-2 h-3.5 w-3.5" />
              {isSubmitting ? "Saving..." : "Save"}
            </Button>
          </div>
        </div>
      </div>
    </form>
  );
}
