"use client";

import { Badge } from "@/components/ui/badge";
import { getNotificationBadgeClass } from "@/lib/badge-styles";
import { formatDateTime } from "@/lib/formatters";

export interface Notification {
  id: string;
  type: "trade" | "error" | "info" | "rebalance";
  message: string;
  createdAt: string;
}

interface NotificationCardProps {
  notification: Notification;
}

export function NotificationCard({ notification }: NotificationCardProps) {
  return (
    <div className="flex items-start gap-4 py-3 border-b border-border/50 last:border-0">
      <Badge variant="default" className={getNotificationBadgeClass(notification.type)}>
        {notification.type}
      </Badge>
      <div className="flex-1 space-y-1">
        <p className="text-sm">{notification.message}</p>
        <p className="text-xs text-muted-foreground">
          {formatDateTime(notification.createdAt)}
        </p>
      </div>
    </div>
  );
}
