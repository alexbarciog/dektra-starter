/**
 * MemoryService (stub)
 * - Stores/retrieves lightweight key-value context for the agent
 * - Replace with durable store later (e.g., Redis, SQLite, vector DB)
 */

export class MemoryService {
  private store = new Map<string, unknown>();

  async get<T = unknown>(key: string): Promise<T | undefined> {
    return this.store.get(key) as T | undefined;
  }

  async set<T = unknown>(key: string, value: T): Promise<void> {
    this.store.set(key, value);
  }
}


