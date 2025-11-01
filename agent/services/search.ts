/**
 * Search service (pluggable web search)
 *
 * Purpose:
 * - Provide a generic interface to web search APIs (Tavily, Serper, custom).
 * - Normalize results for agent consumption.
 * - TODO: Add scraping logic to extract full content from URLs.
 * - TODO: Add ranking/relevance scoring for better result ordering.
 */

export type SearchResult = {
  title: string;
  url: string;
  snippet?: string;
};

type SearchProvider = "tavily" | "serper" | "custom";

function getEnvOrThrow(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing env ${name}`);
  return v;
}

/**
 * Execute a web search query using the configured provider.
 * Returns structured results (title, URL, snippet).
 *
 * Env vars:
 * - SEARCH_PROVIDER: "tavily" | "serper" | "custom" (default: "tavily")
 * - SEARCH_API_KEY: API key for the provider
 * - SEARCH_API_URL: Custom endpoint URL (required if provider="custom")
 */
export async function searchWeb(query: string, limit: number = 5): Promise<SearchResult[]> {
  const provider = (process.env.SEARCH_PROVIDER as SearchProvider) || "tavily";
  const apiKey = getEnvOrThrow("SEARCH_API_KEY");

  try {
    switch (provider) {
      case "tavily":
        return await searchWithTavily(query, apiKey, limit);
      case "serper":
        return await searchWithSerper(query, apiKey, limit);
      case "custom":
        return await searchWithCustom(query, apiKey, limit);
      default:
        throw new Error(`Unknown search provider: ${provider}`);
    }
  } catch (err: any) {
    throw new Error(`searchWeb failed: ${err.message}`);
  }
}

/**
 * Search using Tavily API.
 * Docs: https://docs.tavily.com
 */
async function searchWithTavily(query: string, apiKey: string, limit: number): Promise<SearchResult[]> {
  const res = await fetch("https://api.tavily.com/search", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      api_key: apiKey,
      query,
      search_depth: "basic",
      max_results: limit,
    }),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Tavily API error: ${res.status} ${text}`);
  }

  const data = await res.json();
  const results = data.results || [];
  return results.map((r: any) => ({
    title: r.title || "",
    url: r.url || "",
    snippet: r.content || r.snippet,
  }));
}

/**
 * Search using Serper API.
 * Docs: https://serper.dev
 */
async function searchWithSerper(query: string, apiKey: string, limit: number): Promise<SearchResult[]> {
  const res = await fetch("https://google.serper.dev/search", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-API-KEY": apiKey,
    },
    body: JSON.stringify({
      q: query,
      num: limit,
    }),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Serper API error: ${res.status} ${text}`);
  }

  const data = await res.json();
  const results = data.organic || [];
  return results.map((r: any) => ({
    title: r.title || "",
    url: r.link || r.url || "",
    snippet: r.snippet || r.description,
  }));
}

/**
 * Search using a custom endpoint.
 * Expects POST JSON: { query, limit }
 * Returns JSON: { results: [{ title, url, snippet }] }
 */
async function searchWithCustom(query: string, apiKey: string, limit: number): Promise<SearchResult[]> {
  const apiUrl = getEnvOrThrow("SEARCH_API_URL");
  const res = await fetch(apiUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${apiKey}`,
    },
    body: JSON.stringify({ query, limit }),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Custom search API error: ${res.status} ${text}`);
  }

  const data = await res.json();
  // Support both { results: [...] } and direct array
  const results = Array.isArray(data) ? data : data.results || [];
  return results.map((r: any) => ({
    title: String(r.title || ""),
    url: String(r.url || r.link || ""),
    snippet: r.snippet || r.description || r.content,
  }));
}

// Backward-compatible initializer returning object with methods
export function initSearchService() {
  return {
    search: searchWeb,
  };
}


