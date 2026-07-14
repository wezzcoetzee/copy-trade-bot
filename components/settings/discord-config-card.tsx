import { useState } from "react";
import { UseFormRegister, FieldErrors } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Eye, EyeOff } from "lucide-react";
import type { NotificationsFormData } from "./notifications-form-types";

interface DiscordConfigCardProps {
  register: UseFormRegister<NotificationsFormData>;
  errors: FieldErrors<NotificationsFormData>;
  enabled: boolean;
  onToggle: (enabled: boolean) => void;
}

export function DiscordConfigCard({ register, errors, enabled, onToggle }: DiscordConfigCardProps) {
  const [showUrl, setShowUrl] = useState(false);

  return (
    <section className="space-y-5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-muted">
            <svg className="h-4 w-4 text-muted-foreground" viewBox="0 0 24 24" fill="currentColor">
              <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028 14.09 14.09 0 0 0 1.226-1.994.076.076 0 0 0-.041-.106 13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.03z" />
            </svg>
          </div>
          <div>
            <h3 className="text-base font-semibold tracking-tight">Discord Notifications</h3>
            <p className="text-xs text-muted-foreground">Send notifications to a Discord channel via webhook</p>
          </div>
        </div>
        <Switch checked={enabled} onCheckedChange={onToggle} />
      </div>

      <div className="ml-12 space-y-4">
        <div className="space-y-2">
          <Label htmlFor="discordWebhookUrl" className="text-xs text-muted-foreground">
            Webhook URL
          </Label>
          <div className="relative">
            <Input
              id="discordWebhookUrl"
              type={showUrl ? "text" : "password"}
              {...register("discordWebhookUrl")}
              placeholder="https://discord.com/api/webhooks/..."
              className="pr-9 font-mono text-sm"
            />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="absolute right-0 top-0 h-full w-9 text-muted-foreground hover:text-foreground"
              onClick={() => setShowUrl((prev) => !prev)}
            >
              {showUrl ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </Button>
          </div>
          {errors.discordWebhookUrl && (
            <p className="text-xs text-destructive">{errors.discordWebhookUrl.message as string}</p>
          )}
        </div>
      </div>
    </section>
  );
}
