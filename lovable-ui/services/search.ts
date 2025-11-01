/**
 * SearchService (stub)
 * - Wraps a web search API (e.g., SerpAPI, Tavily)
 * - Returns structured results for the agent to cite
 */

export interface SearchResult {
  title: string;
  url: string;
  snippet?: string;
}

export class SearchService {
  constructor() {
    // TODO: Configure provider/auth via env
  }

  async search(query: string, limit: number = 5): Promise<SearchResult[]>{
    // TODO: Call provider API and normalize results
    return [];
  }
}


