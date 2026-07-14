import { EventEmitter } from "node:events";
import type { Fill } from "../trading/types";
import type { AggregatedFill } from "../copy-trade/types";
import { AGGREGATED_FILL_EVENT } from "../copy-trade/types";

const FILL_EVENT = "trading.fill";
const RECONNECT_EVENT = "websocket.reconnected";

export class BotEventEmitter {
  private emitter = new EventEmitter();

  onFill(handler: (fill: Fill) => void): void {
    this.emitter.on(FILL_EVENT, handler);
  }

  emitFill(fill: Fill): void {
    this.emitter.emit(FILL_EVENT, fill);
  }

  onAggregatedFill(handler: (fill: AggregatedFill) => void): void {
    this.emitter.on(AGGREGATED_FILL_EVENT, handler);
  }

  emitAggregatedFill(fill: AggregatedFill): void {
    this.emitter.emit(AGGREGATED_FILL_EVENT, fill);
  }

  onReconnect(handler: () => void): void {
    this.emitter.on(RECONNECT_EVENT, handler);
  }

  emitReconnect(): void {
    this.emitter.emit(RECONNECT_EVENT);
  }

  removeAllListeners(): void {
    this.emitter.removeAllListeners();
  }
}
