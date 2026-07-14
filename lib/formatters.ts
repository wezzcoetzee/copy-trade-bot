export function formatDollar(value: number): string {
  return `$${(Number(value) || 0).toFixed(2)}`;
}

export function formatSize(value: number): string {
  return (Number(value) || 0).toFixed(4);
}

export function truncateAddress(address: string): string {
  if (!address) return "";
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}

const dateTimeFormat = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
});

export function formatDateTime(value: string | Date): string {
  return dateTimeFormat.format(new Date(value));
}
