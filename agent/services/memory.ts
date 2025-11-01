/**
 * Memory service (multi-tenant with userId/projectId isolation)
 *
 * Purpose:
 * - Store and retrieve contextual facts scoped to userId and projectId.
 * - Track entries with timestamps for context history.
 * - Provides complete isolation between users and projects.
 * - Provides save/load interfaces for persistence (Redis, Postgres, Vector DB).
 */

import { ServiceError, withErrorHandling } from "../utils/errors";
import { logger } from "../utils/logger";

export type MemoryEntry<T = unknown> = {
  value: T;
  timestamp: string; // ISO 8601
  userId: string;
  projectId: string;
  key: string;
};

export type ProjectEntry = {
  entry: unknown;
  timestamp: string;
};

export type MemoryStoreSnapshot = {
  entries: Array<{ userId: string; projectId: string; key: string; entry: MemoryEntry }>;
  projectEntries: Array<{ userId: string; projectId: string; entries: ProjectEntry[] }>;
  exportedAt: string;
};

/**
 * Generate scoped key for user/project isolation
 */
function scopedKey(userId: string, projectId: string, key: string): string {
  return `${userId}:${projectId}:${key}`;
}

/**
 * Generate project history key
 */
function projectHistoryKey(userId: string, projectId: string): string {
  return `${userId}:${projectId}:history`;
}

// In-memory storage (replace with persistent backend)
// Key format: "userId:projectId:key"
const store = new Map<string, MemoryEntry>();
// Key format: "userId:projectId:history"
const projectEntries = new Map<string, ProjectEntry[]>();

/**
 * Get a value by key (scoped to userId and projectId).
 * Returns the stored value or undefined if not found.
 * TODO: Replace with Redis/Postgres/Vector DB query.
 * 
 * @param userId - User identifier for isolation
 * @param projectId - Project identifier for isolation
 * @param key - Memory key (e.g., "preferences.language", "decisions.auth")
 */
export async function memoryGet<T = unknown>(
  userId: string,
  projectId: string,
  key: string
): Promise<T | undefined> {
  return withErrorHandling("memory", "get", async () => {
    const scoped = scopedKey(userId, projectId, key);
    logger.debug(`Getting memory key: ${scoped}`);
    const entry = store.get(scoped);
    return entry ? (entry.value as T) : undefined;
  });
}

/**
 * Set a value by key (scoped to userId and projectId) with timestamp.
 * Overwrites existing value if key exists.
 * TODO: Replace with Redis/Postgres/Vector DB write.
 * 
 * @param userId - User identifier for isolation
 * @param projectId - Project identifier for isolation
 * @param key - Memory key
 * @param value - Value to store (JSON-serializable)
 */
export async function memorySet<T = unknown>(
  userId: string,
  projectId: string,
  key: string,
  value: T
): Promise<void> {
  return withErrorHandling("memory", "set", async () => {
    const scoped = scopedKey(userId, projectId, key);
    logger.debug(`Setting memory key: ${scoped}`);
    store.set(scoped, {
      value,
      timestamp: new Date().toISOString(),
      userId,
      projectId,
      key,
    });
  });
}

/**
 * Append a timestamped entry to a project's history.
 * Useful for tracking actions, decisions, or context over time.
 * TODO: Replace with persistent backend (e.g., append to Postgres table or Redis list).
 * 
 * @param userId - User identifier for isolation
 * @param projectId - Project identifier for isolation
 * @param entry - Entry to append (JSON-serializable)
 */
export async function memoryAppend(
  userId: string,
  projectId: string,
  entry: unknown
): Promise<void> {
  return withErrorHandling("memory", "append", async () => {
    const historyKey = projectHistoryKey(userId, projectId);
    logger.debug(`Appending entry to project: ${historyKey}`);
    const existing = projectEntries.get(historyKey) || [];
    existing.push({
      entry,
      timestamp: new Date().toISOString(),
    });
    projectEntries.set(historyKey, existing);
  });
}

/**
 * List all memory keys for a user/project combination.
 * Returns array of key strings for the specified user and project.
 * 
 * @param userId - User identifier
 * @param projectId - Project identifier
 * @returns Array of memory keys (without the userId:projectId prefix)
 */
export async function memoryList(userId: string, projectId: string): Promise<string[]> {
  return withErrorHandling("memory", "list", async () => {
    const prefix = `${userId}:${projectId}:`;
    const keys: string[] = [];
    
    for (const [scopedKey, entry] of store.entries()) {
      if (scopedKey.startsWith(prefix)) {
        // Extract the actual key (remove userId:projectId: prefix)
        const key = scopedKey.substring(prefix.length);
        keys.push(key);
      }
    }
    
    logger.debug(`Listed ${keys.length} keys for user:${userId} project:${projectId}`);
    return keys;
  });
}

/**
 * Get all entries for a project (chronologically ordered).
 * Returns empty array if project has no entries.
 * 
 * @param userId - User identifier
 * @param projectId - Project identifier
 */
export async function memoryGetProjectEntries(
  userId: string,
  projectId: string
): Promise<ProjectEntry[]> {
  return withErrorHandling("memory", "getProjectEntries", async () => {
    const historyKey = projectHistoryKey(userId, projectId);
    return projectEntries.get(historyKey) || [];
  });
}

/**
 * Save entire memory store to a serializable snapshot.
 * Use this for persistence (save to file, database, etc.)
 * Includes userId and projectId for proper restoration.
 */
export async function memorySave(): Promise<MemoryStoreSnapshot> {
  return withErrorHandling("memory", "save", async () => {
    logger.debug("Saving memory store snapshot");
    
    // Extract userId and projectId from scoped keys
    const entries = Array.from(store.entries()).map(([scopedKey, entry]) => {
      const parts = scopedKey.split(":");
      const userId = parts[0];
      const projectId = parts[1];
      const key = parts.slice(2).join(":"); // Handle keys that might contain colons
      return { userId, projectId, key, entry };
    });
    
    // Extract userId and projectId from history keys
    const projectEntriesList = Array.from(projectEntries.entries()).map(([historyKey, entries]) => {
      const parts = historyKey.split(":");
      const userId = parts[0];
      const projectId = parts[1];
      return { userId, projectId, entries };
    });
    
    return {
      entries,
      projectEntries: projectEntriesList,
      exportedAt: new Date().toISOString(),
    };
  });
}

/**
 * Load memory store from a snapshot.
 * Replaces current in-memory store with loaded data.
 * Restores proper userId/projectId scoping.
 */
export async function memoryLoad(snapshot: MemoryStoreSnapshot): Promise<void> {
  return withErrorHandling("memory", "load", async () => {
    logger.debug(`Loading memory store snapshot (${snapshot.entries.length} entries, ${snapshot.projectEntries.length} projects)`);
    
    // Clear existing data
    store.clear();
    projectEntries.clear();
    
    // Load entries with proper scoping
    for (const { userId, projectId, key, entry } of snapshot.entries) {
      const scoped = scopedKey(userId, projectId, key);
      store.set(scoped, {
        ...entry,
        userId,
        projectId,
        key,
      });
    }
    
    // Load project entries with proper scoping
    for (const { userId, projectId, entries } of snapshot.projectEntries) {
      const historyKey = projectHistoryKey(userId, projectId);
      projectEntries.set(historyKey, entries);
    }
    
    logger.debug("Memory store loaded successfully");
  });
}

/**
 * Clear all memory for a specific user/project (useful for testing or reset).
 * 
 * @param userId - User identifier
 * @param projectId - Project identifier
 */
export async function memoryClear(userId: string, projectId: string): Promise<void> {
  return withErrorHandling("memory", "clear", async () => {
    const prefix = `${userId}:${projectId}:`;
    const historyKey = projectHistoryKey(userId, projectId);
    
    logger.debug(`Clearing memory for user:${userId} project:${projectId}`);
    
    // Remove all entries for this user/project
    for (const key of store.keys()) {
      if (key.startsWith(prefix)) {
        store.delete(key);
      }
    }
    
    // Remove project history
    projectEntries.delete(historyKey);
  });
}

/**
 * Clear all memory (useful for testing or full reset).
 */
export async function memoryClearAll(): Promise<void> {
  return withErrorHandling("memory", "clearAll", async () => {
    logger.debug("Clearing all memory");
    store.clear();
    projectEntries.clear();
  });
}

// Backward-compatible initializer returning object with methods
export function initMemoryService() {
  return {
    get: memoryGet,
    set: memorySet,
    append: memoryAppend,
    list: memoryList,
    getProjectEntries: memoryGetProjectEntries,
    save: memorySave,
    load: memoryLoad,
    clear: memoryClear,
    clearAll: memoryClearAll,
  };
}


