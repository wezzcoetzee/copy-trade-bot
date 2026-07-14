export interface SubscribeMessage {
  op: "subscribe";
  channel: "fills" | "prices";
  wallet: string;
}

export interface UnsubscribeMessage {
  op: "unsubscribe";
  channel: "fills" | "prices";
  wallet: string;
}

export type ClientMessage = SubscribeMessage | UnsubscribeMessage;

export interface FillData {
  coin: string;
  px: string;
  sz: string;
  side: "B" | "A";
  startPosition: string;
  closedPnl: string;
  time: number;
  source?: string;
}

export type ServerMessage =
  | { event: "subscribed"; channel: string; wallet: string; assets?: string[] }
  | { event: "fill"; channel: string; wallet: string; data: FillData }
  | { event: "prices"; channel: string; data: Record<string, string> }
  | { event: "error"; message: string }
  | { event: "unsubscribed"; channel: string; wallet: string };
