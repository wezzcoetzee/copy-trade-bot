import { createLogger } from "@/src/bot/logger";

const logger = createLogger({ component: "ErrorHandler" });

export class ErrorHandler {
  static extractMessage(error: unknown): string {
    if (error instanceof Error) {
      return error.message;
    }
    if (typeof error === 'string') {
      return error;
    }
    return String(error);
  }

  static safeMessage(error: unknown): string {
    logger.error(this.extractMessage(error), error);
    if (process.env.NODE_ENV === 'production') {
      return 'Internal server error';
    }
    return this.extractMessage(error);
  }

  static formatContext(context: string, error: unknown): string {
    return `${context}: ${this.extractMessage(error)}`;
  }
}
