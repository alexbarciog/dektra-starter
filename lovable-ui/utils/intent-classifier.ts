/**
 * Intent classification for chat messages
 * 
 * Determines whether a user message should be:
 * - Routed to Claude Code Agent (code_edit)
 * - Handled as a question (question)
 * - Treated as casual chat (chat)
 */

export type Intent = "code_edit" | "question" | "chat";

/**
 * Keywords and patterns that indicate code editing intent
 */
const CODE_EDIT_PATTERNS = [
  // Action verbs
  /\b(add|create|make|build|generate|implement|write|update|modify|change|edit|fix|remove|delete|refactor|improve|enhance|optimize)\b/i,
  // Code-related terms
  /\b(component|function|feature|page|screen|button|form|api|endpoint|route|service|module|file|code)\b/i,
  // Common requests
  /\b(add|enable|disable|show|hide|style|color|layout|design|ui|ux)\b/i,
  // Error-related
  /\b(fix|error|bug|issue|problem|broken|not working|doesn't work|failing)\b/i,
  // Deployment/environment
  /\b(deploy|deployment|environment|test|staging|production|build|run|execute)\b/i,
  // Configuration
  /\b(configure|setup|install|initialize|config|settings)\b/i,
];

/**
 * Keywords that indicate question intent
 */
const QUESTION_PATTERNS = [
  /\b(why|what|how|when|where|which|who|explain|describe|tell me|can you|should i|is there)\b/i,
  /\?/g, // Question mark
];

/**
 * Keywords that indicate casual chat
 */
const CHAT_PATTERNS = [
  /\b(hi|hello|hey|thanks|thank you|please|yes|no|ok|okay|sure|good|great|cool|awesome)\b/i,
];

/**
 * Classify user intent based on message content
 * 
 * @param message - User's message
 * @returns Intent classification
 */
export function classifyIntent(message: string): Intent {
  const lowerMessage = message.toLowerCase().trim();

  // Empty or very short messages are chat
  if (lowerMessage.length < 3) {
    return "chat";
  }

  // Check for code edit patterns
  const codeEditScore = CODE_EDIT_PATTERNS.reduce((score, pattern) => {
    const matches = message.match(pattern);
    return score + (matches ? matches.length : 0);
  }, 0);

  // Check for question patterns
  const questionScore = QUESTION_PATTERNS.reduce((score, pattern) => {
    const matches = message.match(pattern);
    return score + (matches ? matches.length : 0);
  }, 0);

  // Check for chat patterns
  const chatScore = CHAT_PATTERNS.reduce((score, pattern) => {
    const matches = lowerMessage.match(pattern);
    return score + (matches ? matches.length : 0);
  }, 0);

  // Decision logic:
  // 1. If code edit score is high (2+), it's a code edit
  // 2. If question score is high (2+) and code edit is low, it's a question
  // 3. If only chat patterns and no action verbs, it's chat
  // 4. Default to code_edit if ambiguous (safe default for a code platform)

  if (codeEditScore >= 2) {
    return "code_edit";
  }

  if (questionScore >= 2 && codeEditScore === 0) {
    return "question";
  }

  if (chatScore >= 2 && codeEditScore === 0 && questionScore === 0) {
    return "chat";
  }

  // Default to code_edit for ambiguous cases (this is a code platform)
  // Users are likely asking for code changes even if not explicitly stated
  return "code_edit";
}

/**
 * Get a user-friendly description of the intent
 */
export function getIntentDescription(intent: Intent): string {
  switch (intent) {
    case "code_edit":
      return "Code modification request";
    case "question":
      return "Question or inquiry";
    case "chat":
      return "Casual conversation";
    default:
      return "Unknown";
  }
}

