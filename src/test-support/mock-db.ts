import { vi } from "vitest";
import type { Db } from "../../lib/db";

/** A stand-in for one `db.orm.public.<Model>` collection: filters chain, terminals are plain mocks. */
export function createMockCollection() {
  const collection = {
    where: vi.fn(),
    whereUnique: vi.fn(),
    select: vi.fn(),
    orderBy: vi.fn(),
    offset: vi.fn(),
    limit: vi.fn(),
    all: vi.fn().mockResolvedValue([]),
    first: vi.fn().mockResolvedValue(null),
    firstOrThrow: vi.fn(),
    create: vi.fn(),
    updateFirst: vi.fn(),
    aggregate: vi.fn(),
  };
  for (const chain of ["where", "whereUnique", "select", "orderBy", "offset", "limit"] as const) {
    collection[chain].mockReturnValue(collection);
  }
  return collection;
}

export function createMockDb() {
  const Bot = createMockCollection();
  const Trade = createMockCollection();
  const Notification = createMockCollection();
  const db = { orm: { public: { Bot, Trade, Notification } } } as unknown as Db;
  return { db, Bot, Trade, Notification };
}
