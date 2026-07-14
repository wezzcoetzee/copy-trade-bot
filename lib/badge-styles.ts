export function getSideBadgeClass(side: "long" | "short"): string {
  return side === "long"
    ? "bg-success/10 text-success"
    : "bg-destructive/10 text-destructive";
}

export function getActionBadgeClass(action: "open" | "close"): string {
  return action === "open"
    ? "bg-info/10 text-info"
    : "bg-primary/10 text-primary";
}

export function getNotificationBadgeClass(
  type: "trade" | "error" | "info" | "rebalance"
): string {
  switch (type) {
    case "trade":
      return "bg-success/10 text-success";
    case "error":
      return "bg-destructive/10 text-destructive";
    case "info":
      return "bg-info/10 text-info";
    case "rebalance":
      return "bg-primary/10 text-primary";
    default:
      return "";
  }
}

export function getStatusBadgeClass(running: boolean): string {
  return running
    ? "bg-success/10 text-success"
    : "bg-destructive/10 text-destructive";
}

export function getPnlClass(value: number | undefined): string {
  return (value ?? 0) >= 0 ? "text-success" : "text-destructive";
}
