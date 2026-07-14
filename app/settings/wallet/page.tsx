"use client";

import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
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
import { useRouter } from "next/navigation";
import { RotateCw, Save, Trash2 } from "lucide-react";
import { useActiveBot } from "@/hooks/use-active-bot";
import { WalletConfigCard } from "@/components/settings/wallet-config-card";
import { useSettings } from "@/hooks/use-settings";

const walletSchema = z.object({
  name: z.string().min(1, "Bot name is required"),
  copyWalletAddress: z.string().min(1, "Copy wallet address is required"),
  privateKey: z.string().optional(),
});

type WalletFormData = z.infer<typeof walletSchema>;

export default function WalletSettingsPage() {
  const router = useRouter();
  const { activeBot, refetchBots } = useActiveBot();
  const { config, loading, saveConfig, restartBot } = useSettings();
  const [deleting, setDeleting] = useState(false);

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors, isDirty, isSubmitting },
  } = useForm<WalletFormData>({
    resolver: zodResolver(walletSchema),
    defaultValues: { name: "", copyWalletAddress: "", privateKey: "" },
  });

  useEffect(() => {
    if (config) {
      setValue("name", config.name ?? "");
      setValue("copyWalletAddress", config.copyWalletAddress);
    }
  }, [config, setValue]);

  const handleDeleteBot = async (): Promise<void> => {
    if (!activeBot) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/bots/${activeBot.id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Failed to delete bot");
      localStorage.removeItem("active-bot-id");
      await refetchBots();
      router.push("/bots/new");
    } catch {
      setDeleting(false);
    }
  };

  const onSubmit = async (data: WalletFormData) => {
    const payload: Record<string, unknown> = {
      name: data.name,
      copyWalletAddress: data.copyWalletAddress,
    };
    if (data.privateKey) {
      payload.privateKey = data.privateKey;
    }
    await saveConfig(payload);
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
    <>
    <form onSubmit={handleSubmit(onSubmit)}>
      <Card>
        <CardContent className="p-6">
          <WalletConfigCard
            register={register}
            errors={errors}
            botWalletAddress={config?.botWalletAddress ?? ""}
          />
        </CardContent>
      </Card>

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

            <Button type="submit" size="sm" disabled={isSubmitting}>
              <Save className="mr-2 h-3.5 w-3.5" />
              {isSubmitting ? "Saving..." : "Save"}
            </Button>
          </div>
        </div>
      </div>
    </form>

      <Card className="mt-6 border-destructive/30">
        <CardContent className="p-6">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-medium text-destructive">Danger Zone</h3>
              <p className="mt-1 text-xs text-muted-foreground">
                Permanently delete this bot and all its data
              </p>
            </div>
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant="destructive" size="sm" disabled={deleting}>
                  <Trash2 className="mr-2 h-3.5 w-3.5" />
                  {deleting ? "Deleting..." : "Delete Bot"}
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Delete bot?</AlertDialogTitle>
                  <AlertDialogDescription>
                    This will permanently delete <strong>{activeBot?.name}</strong> and
                    all its trade history and notifications. This cannot be undone.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction onClick={handleDeleteBot}>
                    Delete
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>
        </CardContent>
      </Card>
    </>
  );
}
