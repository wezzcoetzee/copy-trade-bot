import type { OpenAPIV3 } from "./openapi-types";

const errorResponse: OpenAPIV3.SchemaObject = {
  type: "object",
  properties: {
    error: { type: "string" },
  },
  required: ["error"],
};

const paginationParams: OpenAPIV3.ParameterObject[] = [
  {
    name: "page",
    in: "query",
    schema: { type: "integer", default: 1, minimum: 1 },
  },
  {
    name: "limit",
    in: "query",
    schema: { type: "integer", default: 50, minimum: 1, maximum: 100 },
  },
];

const positionWithPnl: OpenAPIV3.SchemaObject = {
  type: "object",
  properties: {
    symbol: { type: "string", example: "ETH" },
    side: { type: "string", enum: ["long", "short"] },
    size: { type: "number", example: 0.5 },
    entryPrice: { type: "number", example: 3200.5 },
    currentPrice: { type: "number", example: 3250.0 },
    unrealizedPnl: { type: "number", example: 24.75 },
    leverage: { type: "integer", example: 5 },
  },
};

const tradeSchema: OpenAPIV3.SchemaObject = {
  type: "object",
  properties: {
    id: { type: "string" },
    symbol: { type: "string", example: "ETH" },
    side: { type: "string", example: "buy" },
    size: { type: "number", example: 0.5 },
    price: { type: "number", example: 3200.5 },
    action: { type: "string", example: "copy" },
    pnl: { type: "number", nullable: true },
    leverage: { type: "integer", nullable: true },
    orderId: { type: "string", nullable: true },
    botBalance: { type: "number", nullable: true },
    createdAt: { type: "string", format: "date-time" },
  },
};

const notificationSchema: OpenAPIV3.SchemaObject = {
  type: "object",
  properties: {
    id: { type: "string" },
    type: { type: "string" },
    message: { type: "string" },
    createdAt: { type: "string", format: "date-time" },
  },
};

const configSchema: OpenAPIV3.SchemaObject = {
  type: "object",
  properties: {
    copyWalletAddress: { type: "string" },
    botWalletAddress: { type: "string" },
    tradeMultiplier: { type: "number" },
    debounceMs: { type: "integer" },
    enableTrading: { type: "boolean" },
    port: { type: "integer" },
  },
};

export const openApiSpec: OpenAPIV3.Document = {
  openapi: "3.0.3",
  info: {
    title: "Copy Trade Bot API",
    version: "0.1.0",
    description:
      "API for the copy trading bot dashboard. Manages positions, trades, configuration, and bot lifecycle.",
  },
  paths: {
    "/api/balance": {
      get: {
        tags: ["Wallet"],
        summary: "Get bot wallet balance",
        responses: {
          "200": {
            description: "Current bot wallet balance",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    balance: { type: "number", example: 10523.45 },
                    walletAddress: { type: "string", example: "0x..." },
                  },
                },
              },
            },
          },
          "500": {
            description: "Server error",
            content: { "application/json": { schema: errorResponse } },
          },
        },
      },
    },
    "/api/positions": {
      get: {
        tags: ["Positions"],
        summary: "Get bot positions with unrealized PnL",
        responses: {
          "200": {
            description: "List of bot positions",
            content: {
              "application/json": {
                schema: { type: "array", items: positionWithPnl },
              },
            },
          },
          "500": {
            description: "Server error",
            content: { "application/json": { schema: errorResponse } },
          },
        },
      },
    },
    "/api/positions/copy": {
      get: {
        tags: ["Positions"],
        summary: "Get copy wallet positions with unrealized PnL",
        responses: {
          "200": {
            description: "List of copy wallet positions",
            content: {
              "application/json": {
                schema: { type: "array", items: positionWithPnl },
              },
            },
          },
          "400": {
            description: "Copy wallet not configured",
            content: { "application/json": { schema: errorResponse } },
          },
          "500": {
            description: "Server error",
            content: { "application/json": { schema: errorResponse } },
          },
        },
      },
    },
    "/api/positions/close": {
      post: {
        tags: ["Positions"],
        summary: "Close a single position by symbol",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["symbol"],
                properties: {
                  symbol: { type: "string", example: "ETH" },
                },
              },
            },
          },
        },
        responses: {
          "200": { description: "Position close result" },
          "400": {
            description: "Symbol is required",
            content: { "application/json": { schema: errorResponse } },
          },
          "404": {
            description: "No open position for symbol",
            content: { "application/json": { schema: errorResponse } },
          },
          "500": {
            description: "Server error",
            content: { "application/json": { schema: errorResponse } },
          },
        },
      },
    },
    "/api/close-all": {
      post: {
        tags: ["Positions"],
        summary: "Emergency close all positions",
        responses: {
          "200": { description: "Close all result" },
          "500": {
            description: "Server error",
            content: { "application/json": { schema: errorResponse } },
          },
        },
      },
    },
    "/api/rebalance": {
      post: {
        tags: ["Positions"],
        summary: "Rebalance positions to match copy wallet",
        parameters: [
          {
            name: "dryRun",
            in: "query",
            schema: { type: "boolean", default: false },
            description: "Preview rebalance without executing",
          },
        ],
        responses: {
          "200": { description: "Rebalance result" },
          "500": {
            description: "Server error",
            content: { "application/json": { schema: errorResponse } },
          },
        },
      },
    },
    "/api/trades": {
      get: {
        tags: ["Trades"],
        summary: "Get paginated trade history",
        parameters: [
          ...paginationParams,
          {
            name: "symbol",
            in: "query",
            schema: { type: "string" },
            description: "Filter by symbol",
          },
          {
            name: "side",
            in: "query",
            schema: { type: "string" },
            description: "Filter by side (buy/sell)",
          },
          {
            name: "action",
            in: "query",
            schema: { type: "string" },
            description: "Filter by action (copy, close, rebalance)",
          },
          {
            name: "from",
            in: "query",
            schema: { type: "string", format: "date-time" },
            description: "Filter from date",
          },
          {
            name: "to",
            in: "query",
            schema: { type: "string", format: "date-time" },
            description: "Filter to date",
          },
        ],
        responses: {
          "200": {
            description: "Paginated trade list",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    trades: { type: "array", items: tradeSchema },
                    total: { type: "integer" },
                    page: { type: "integer" },
                    limit: { type: "integer" },
                  },
                },
              },
            },
          },
          "500": {
            description: "Server error",
            content: { "application/json": { schema: errorResponse } },
          },
        },
      },
    },
    "/api/config": {
      get: {
        tags: ["Configuration"],
        summary: "Get current bot configuration",
        responses: {
          "200": {
            description: "Bot configuration (secrets redacted)",
            content: {
              "application/json": { schema: configSchema },
            },
          },
          "500": {
            description: "Server error",
            content: { "application/json": { schema: errorResponse } },
          },
        },
      },
      put: {
        tags: ["Configuration"],
        summary: "Update bot configuration",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: {
                  copyWalletAddress: { type: "string" },
                  tradeMultiplier: { type: "number" },
                  debounceMs: { type: "integer" },
                  enableTrading: { type: "boolean" },
                },
              },
            },
          },
        },
        responses: {
          "200": {
            description: "Updated configuration",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    config: configSchema,
                    restartRequired: { type: "boolean" },
                  },
                },
              },
            },
          },
          "500": {
            description: "Server error",
            content: { "application/json": { schema: errorResponse } },
          },
        },
      },
    },
    "/api/notifications": {
      get: {
        tags: ["Notifications"],
        summary: "Get paginated notification log",
        parameters: paginationParams,
        responses: {
          "200": {
            description: "Paginated notification list",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    notifications: {
                      type: "array",
                      items: notificationSchema,
                    },
                    total: { type: "integer" },
                    page: { type: "integer" },
                    limit: { type: "integer" },
                  },
                },
              },
            },
          },
          "500": {
            description: "Server error",
            content: { "application/json": { schema: errorResponse } },
          },
        },
      },
      delete: {
        tags: ["Notifications"],
        summary: "Clear all notifications",
        responses: {
          "200": {
            description: "Notifications cleared",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: { success: { type: "boolean" } },
                },
              },
            },
          },
          "500": {
            description: "Server error",
            content: { "application/json": { schema: errorResponse } },
          },
        },
      },
    },
    "/api/bot/status": {
      get: {
        tags: ["Bot"],
        summary: "Get bot running status",
        responses: {
          "200": {
            description: "Bot status",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    running: { type: "boolean" },
                  },
                },
              },
            },
          },
          "500": {
            description: "Server error",
            content: { "application/json": { schema: errorResponse } },
          },
        },
      },
    },
    "/api/bot/restart": {
      post: {
        tags: ["Bot"],
        summary: "Restart bot runtime",
        responses: {
          "200": {
            description: "Bot restarted",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: { success: { type: "boolean" } },
                },
              },
            },
          },
          "500": {
            description: "Server error",
            content: { "application/json": { schema: errorResponse } },
          },
        },
      },
    },
  },
  tags: [
    { name: "Wallet", description: "Wallet balance operations" },
    { name: "Positions", description: "Position management" },
    { name: "Trades", description: "Trade history" },
    { name: "Configuration", description: "Bot configuration" },
    { name: "Notifications", description: "Notification log" },
    { name: "Bot", description: "Bot lifecycle management" },
  ],
};
