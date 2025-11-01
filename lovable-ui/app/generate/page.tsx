"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import Navbar from "@/components/Navbar";
import IPhoneFrame from "@/components/IPhoneFrame";
import ExpoQRCode from "@/components/ExpoQRCode";
import TypingIndicator from "@/components/TypingIndicator";
import { classifyIntent, type Intent } from "@/utils/intent-classifier";

type AgentStage = "planning" | "searching" | "reading" | "editing" | "committing" | "testing" | "running" | "done";

interface Message {
  type: "claude_message" | "tool_use" | "tool_result" | "progress" | "error" | "complete" | "status" | "status_update" | "final_summary" | "file_action" | "activity";
  content?: string;
  name?: string;
  input?: any;
  result?: any;
  message?: string;
  snackUrl?: string;
  qrCodeUrl?: string;
  autoHide?: boolean;
  duration?: number;
  id?: string;
  stage?: AgentStage;
  toolName?: string;
  reasoning?: string;
  timestamp?: string;
  // File action specific fields
  action?: "create" | "edit" | "view";
  file?: string;
  // Activity specific fields
  activityContent?: {
    icon: string;
    message: string;
    status: "in_progress" | "completed" | "error";
  };
}

export default function GeneratePage() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const initialPrompt = searchParams.get("prompt") || "";

  const [messages, setMessages] = useState<Message[]>([]);
  const [snackUrl, setSnackUrl] = useState<string | null>(null);
  const [qrCodeUrl, setQrCodeUrl] = useState<string | null>(null);
  const [snackId, setSnackId] = useState<string | null>(null);
  const [thinkingId, setThinkingId] = useState<string | null>(null);
  const [thinkingStart, setThinkingStart] = useState<number | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [inputMessage, setInputMessage] = useState("");
  const [conversationHistory, setConversationHistory] = useState<Array<{role: string, content: string}>>([]);
  const [devMode, setDevMode] = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [lastUserMessage, setLastUserMessage] = useState<string>("");
  const [userId, setUserId] = useState<string>("default-user");
  const [projectId, setProjectId] = useState<string>("default-project");
  const [workspaceId, setWorkspaceId] = useState<string | null>(null);
  const [githubRepo, setGithubRepo] = useState<string | null>(null);
  // Single status notification state - updates text instead of creating new messages
  const [currentStatus, setCurrentStatus] = useState<{ text: string; stage?: AgentStage; showSpinner?: boolean } | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const planningRef = useRef<boolean>(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const hasStartedRef = useRef(false);
  
  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };
  
  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  // Load memory from localStorage (snackId + conversation + context)
  useEffect(() => {
    try {
      const savedSnackId = window.localStorage.getItem("snackId");
      const savedHistory = window.localStorage.getItem("conversationHistory");
      const savedUserId = window.localStorage.getItem("userId");
      const savedProjectId = window.localStorage.getItem("projectId");
      const savedWorkspaceId = window.localStorage.getItem("workspaceId");
      const savedGithubRepo = window.localStorage.getItem("githubRepo");
      
      if (savedSnackId) setSnackId(savedSnackId);
      if (savedHistory) setConversationHistory(JSON.parse(savedHistory));
      if (savedUserId) setUserId(savedUserId);
      if (savedProjectId) setProjectId(savedProjectId);
      if (savedWorkspaceId) setWorkspaceId(savedWorkspaceId);
      if (savedGithubRepo) setGithubRepo(savedGithubRepo);
      
      // Derive projectId from snackId if not set
      if (!savedProjectId && savedSnackId) {
        const derivedProjectId = `project-${savedSnackId}`;
        setProjectId(derivedProjectId);
        try { window.localStorage.setItem("projectId", derivedProjectId); } catch {}
      }
    } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  
  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setDropdownOpen(false);
      }
    };

    if (dropdownOpen) {
      document.addEventListener("mousedown", handleClickOutside);
    }

    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [dropdownOpen]);
  
  /**
   * Call Claude Code Agent API with project context
   */
  const callAgentAPI = useCallback(async (userPrompt: string) => {
    const finalizeThinking = () => {
      if (thinkingId && thinkingStart) {
        const elapsed = Math.max(0, Math.round((Date.now() - thinkingStart) / 1000));
        setMessages(prev => prev
          .map(m => m.id === thinkingId ? { type: "status", message: `Thought for ${elapsed} seconds`, id: thinkingId } as any : m)
          .filter(m => !(m.type === 'status' && (m as any).message?.toLowerCase().startsWith('thinking')))
        );
      } else {
        setMessages(prev => prev.filter(m => !(m.type === 'status' && (m as any).message?.toLowerCase().startsWith('thinking'))));
      }
      setThinkingId(null);
      setThinkingStart(null);
      planningRef.current = false;
    };

    // Setup abort controller for this request
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    const response = await fetch("/api/generate-agent", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      signal: controller.signal,
      body: JSON.stringify({
        prompt: userPrompt,
        userId: userId,
        projectId: projectId,
        workspaceId: workspaceId,
        githubRepo: githubRepo,
      }),
    });

    if (!response.ok) {
      const raw = await response.text();
      try {
        const errorData = JSON.parse(raw);
        throw new Error(errorData.error || "Failed to execute agent task");
      } catch {
        throw new Error(raw?.slice(0, 200) || "Failed to execute agent task");
      }
    }

    const reader = response.body?.getReader();
    const decoder = new TextDecoder();

    if (!reader) {
      throw new Error("No response body");
    }

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      const chunk = decoder.decode(value);
      const lines = chunk.split("\n");

      for (const line of lines) {
        if (line.startsWith("data: ")) {
          const data = line.slice(6);

          if (data === "[DONE]") {
            finalizeThinking();
            setIsGenerating(false);
            break;
          }

          try {
            const trimmed = data.trim();
            if (!(trimmed.startsWith('{') || trimmed.startsWith('['))) {
              if (trimmed.startsWith('<')) {
                setError("Server error: " + trimmed.slice(0, 200));
                setIsGenerating(false);
                break;
              }
              continue;
            }
            const message = JSON.parse(trimmed) as Message;
            
            if (message.type === "error") {
              throw new Error(message.message);
            } else if (message.type === "complete") {
              finalizeThinking();
              setIsGenerating(false);
              // Clear status notification when complete
              setCurrentStatus(null);

              // Display final result as assistant message
              if (message.result) {
                setMessages(prev => [...prev, {
                  type: "final_summary",
                  message: message.result as string,
                }]);
              }

              // Update conversation history
              setConversationHistory(prev => [...prev, {
                role: "assistant",
                content: message.result as string || "Task completed successfully."
              }]);
              try { window.localStorage.setItem("conversationHistory", JSON.stringify([
                ...conversationHistory,
                { role: "assistant", content: message.result as string || "Task completed successfully." }
              ])); } catch {}
              
              // Save githubRepo if returned
              if ((message as any).githubRepo) {
                setGithubRepo((message as any).githubRepo);
                try { window.localStorage.setItem("githubRepo", (message as any).githubRepo); } catch {}
              }
            } else {
              // Handle activity - add to messages for display in activity feed
              if (message.type === "activity" && message.content) {
                setMessages(prev => [...prev, {
                  type: "activity",
                  activityContent: message.content,
                  toolName: message.toolName,
                  timestamp: message.timestamp,
                  id: `activity_${Date.now()}_${Math.random()}`,
                }]);
                continue;
              }
              
              // Handle file_action - add to messages for display as cards
              if (message.type === "file_action") {
                setMessages(prev => [...prev, {
                  type: "file_action",
                  action: message.action,
                  file: message.file,
                  message: message.message,
                  timestamp: message.timestamp,
                  id: `file_${Date.now()}_${Math.random()}`,
                }]);
                continue;
              }
              
              // Handle status_update - update single notification instead of adding new message
              if (message.type === "status_update") {
                const stage = message.stage || "running";
                const statusText = message.message || "";
                // Check for duplicates - only update if text actually changed
                if (currentStatus?.text !== statusText) {
                  setCurrentStatus({
                    text: statusText,
                    stage: stage as AgentStage,
                    showSpinner: stage !== "done"
                  });
                }
                // Don't add status_update messages to the messages array
                continue;
              }
              
              // Handle status messages (like "Thinking...") - also update single notification
              if (message.type === "status") {
                const statusText = message.message || "";
                const txtLower = statusText.toLowerCase();
                // Check if this is a notification message (not an auto-hide message)
                if (txtLower.startsWith('thinking') || txtLower.includes('analyzing request')) {
                  // Check for duplicates - only update if text actually changed
                  if (currentStatus?.text !== statusText) {
                    setCurrentStatus({
                      text: statusText,
                      showSpinner: true
                    });
                  }
                  // Don't add to messages array
                  continue;
                }
              }
              
              // Handle other messages
              if (message.type !== "status" && message.type !== "status_update" && planningRef.current) {
                planningRef.current = false;
                setThinkingId(null);
                setThinkingStart(null);
                // Clear status notification when non-status messages arrive
                setCurrentStatus(null);
              }
              setMessages((prev) => [...prev, message]);
            }
          } catch (e) {
            // Ignore parse errors
          }
        }
      }
    }
  }, [userId, projectId, workspaceId, thinkingId, thinkingStart, conversationHistory]);

  const generateWebsite = useCallback(async (userPrompt: string) => {
    // Clear previous status notification when starting new generation
    setCurrentStatus(null);
    try {
      const finalizeThinking = () => {
        if (thinkingId && thinkingStart) {
          const elapsed = Math.max(0, Math.round((Date.now() - thinkingStart) / 1000));
          setMessages(prev => prev
            .map(m => m.id === thinkingId ? { type: "status", message: `Thought for ${elapsed} seconds`, id: thinkingId } as any : m)
            .filter(m => !(m.type === 'status' && (m as any).message?.toLowerCase().startsWith('thinking')))
          );
        } else {
          // Even if IDs don't match, remove any stray Thinking... statuses
          setMessages(prev => prev.filter(m => !(m.type === 'status' && (m as any).message?.toLowerCase().startsWith('thinking'))));
        }
        setThinkingId(null);
        setThinkingStart(null);
        planningRef.current = false;
      };
      // Setup abort controller for this request
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      // If we have a Snack ID, update it; otherwise create new
      const endpoint = snackId ? "/api/update-snack" : "/api/generate-snack";

      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        signal: controller.signal,
        body: JSON.stringify({
          prompt: userPrompt,
          conversationHistory: conversationHistory,
          snackId: snackId // Include for updates
        }),
      });

      if (!response.ok) {
        const raw = await response.text();
        try {
          const errorData = JSON.parse(raw);
          throw new Error(errorData.error || "Failed to generate website");
        } catch {
          throw new Error(raw?.slice(0, 200) || "Failed to generate website");
        }
      }

      const reader = response.body?.getReader();
      const decoder = new TextDecoder();

      if (!reader) {
        throw new Error("No response body");
      }

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        const chunk = decoder.decode(value);
        const lines = chunk.split("\n");

        for (const line of lines) {
          if (line.startsWith("data: ")) {
            const data = line.slice(6);

            if (data === "[DONE]") {
              finalizeThinking();
              setIsGenerating(false);
              break;
            }

            try {
              // Only attempt to parse JSON payloads
              const trimmed = data.trim();
              if (!(trimmed.startsWith('{') || trimmed.startsWith('['))) {
                if (trimmed.startsWith('<')) {
                  // Likely an HTML error page leaked into the stream
                  setError("Server error: " + trimmed.slice(0, 200));
                  setIsGenerating(false);
                  break;
                }
                continue;
              }
              const message = JSON.parse(trimmed) as Message;
              
              if (message.type === "error") {
                throw new Error(message.message);
              } else if (message.type === "complete") {
                // Close thinking state and show duration
                finalizeThinking();
                // Store Snack info for future updates (always refresh to latest)
                if (message.snackUrl) {
                  const id = message.snackUrl.split('/').pop();
                  setSnackId(id || null);
                  try { window.localStorage.setItem("snackId", id || ""); } catch {}
                }
                setSnackUrl(message.snackUrl || snackUrl);
                setQrCodeUrl(message.qrCodeUrl || qrCodeUrl);
                setIsGenerating(false);

                // Update conversation history with assistant response
                setConversationHistory(prev => [...prev, {
                  role: "assistant",
                  content: "I've updated the app based on your request."
                }]);
                try { window.localStorage.setItem("conversationHistory", JSON.stringify([
                  ...conversationHistory,
                  { role: "assistant", content: "I've updated the app based on your request." }
                ])); } catch {}

                // Ensure a friendly, contextual summary appears in Normal chat (if server didn't send one)
                setMessages(prev => {
                  const hasSummary = prev.some(m => m.type === 'final_summary');
                  if (hasSummary) return prev;

                  // Pull context: last 2 user messages and any progress notes since planning ended
                  const recentUsers = [...conversationHistory]
                    .filter(m => m.role === 'user')
                    .slice(-2)
                    .map(m => `• ${m.content}`)
                    .join('\n');

                  const rawProgress = prev
                    .filter(m => m.type === 'progress' && typeof (m as any).message === 'string')
                    .map(m => (m as any).message as string)
                    .filter(t => t && !t.startsWith('User:'))
                    .slice(-16);

                  // Strictly redact any Snack/QR/URL/IDs/internal markers
                  const redacted = rawProgress.filter(t => {
                    const s = t.toLowerCase();
                    if (s.includes('snack')) return false;
                    if (s.includes('qr')) return false;
                    if (s.includes('expo')) return false;
                    if (s.includes('http://') || s.includes('https://')) return false;
                    if (s.includes('__')) return false;
                    if (s.includes('local:') || s.includes('generated-apps')) return false;
                    if (/[{}\[\]"]/.test(s)) return false; // likely JSON
                    if (/[a-z]:\\/i.test(t)) return false; // windows path
                    if (/\b(id|key|hash|token|secret|result)\b/i.test(t)) return false;
                    return true;
                  });

                  // Allow-list to keep only user-meaningful updates
                  const friendly = redacted
                    .map(t => t.replace(/^\s*[\-•✓=]?\s*/, ''))
                    .map(txt => {
                      const s = txt.toLowerCase();
                      if (/fix|resolved|error|bug/.test(s)) return 'Fixed an issue and ensured the app runs properly.';
                      if (/update|updated|change|changed|modify|modified/.test(s)) return 'Applied the requested updates.';
                      if (/add|added|create|created/.test(s)) return 'Added the requested feature or content.';
                      if (/remove|removed|delete|deleted/.test(s)) return 'Removed items you no longer wanted.';
                      if (/style|color|text|copy|layout|button|screen/.test(s)) return 'Adjusted styling and content as requested.';
                      if (/generate|generated|build|built/.test(s)) return 'Generated the latest version of your app.';
                      return null; // drop anything too technical
                    })
                    .filter(Boolean) as string[];

                  const dedup = Array.from(new Set(friendly)).slice(-5);

                  const actions = dedup.length
                    ? `\n\nWhat I did:\n${dedup.map(t => `• ${t}`).join('\n')}`
                    : '';

                  const header = snackId ? 'I updated your existing app.' : 'I created your new app.';

                  const plain = [
                    `All set! ${header}`,
                    recentUsers ? `\nYour recent request(s):\n${recentUsers}` : '',
                    actions,
                    '\n\nYou can preview the result on the right and scan the QR code to try it on your phone. If you want to adjust colors, text, or layout, just tell me what to change, and I’ll apply it right away.'
                  ].join('');

                  const clamped = plain.length > 4000 ? plain.slice(0, 3997) + '...' : plain;
                  return [...prev, { type: 'final_summary', message: clamped } as any];
                });
              } else if (message.type === "status" && message.autoHide) {
                // Add status message with unique ID (do not remove Thinking... from state; hide it at render time)
                const messageId = `status-${Date.now()}`;
                const statusMessage = { ...message, id: messageId };
                setMessages((prev) => [...prev, statusMessage]);

                // Auto-hide after duration
                setTimeout(() => {
                  setMessages((prev) => prev.filter(m => m.id !== messageId));
                }, message.duration || 2000);
              } else if (message.type === "final_summary") {
                // Add persistent summary message
                const txt = (message as any).message || "";
                const clamped = txt.length > 4000 ? txt.slice(0, 3997) + "..." : txt;
                // Remove any lingering 'Thinking...' statuses before adding summary
                setMessages((prev) => [
                  ...prev.filter(m => !(m.type === 'status' && (m as any).message?.toLowerCase().startsWith('thinking'))),
                  { ...message, message: clamped }
                ]);
              } else {
                // Handle activity - add to messages for display in activity feed
                if (message.type === "activity" && message.content) {
                  setMessages(prev => [...prev, {
                    type: "activity",
                    activityContent: message.content,
                    toolName: message.toolName,
                    timestamp: message.timestamp,
                    id: `activity_${Date.now()}_${Math.random()}`,
                  }]);
                  continue;
                }
                
                // Handle file_action - add to messages for display as cards
                if (message.type === "file_action") {
                  setMessages(prev => [...prev, {
                    type: "file_action",
                    action: message.action,
                    file: message.file,
                    message: message.message,
                    timestamp: message.timestamp,
                    id: `file_${Date.now()}_${Math.random()}`,
                  }]);
                  continue;
                }
                
                // Handle status_update - update single notification instead of adding new message
                if (message.type === "status_update") {
                  const stage = message.stage || "running";
                  const statusText = message.message || "";
                  // Check for duplicates - only update if text actually changed
                  if (currentStatus?.text !== statusText) {
                    setCurrentStatus({
                      text: statusText,
                      stage: stage as AgentStage,
                      showSpinner: stage !== "done"
                    });
                  }
                  // Don't add status_update messages to the messages array
                  continue;
                }
                
                // Handle status messages (like "Thinking...") - also update single notification
                if (message.type === "status") {
                  const statusText = message.message || "";
                  const txtLower = statusText.toLowerCase();
                  // Check if this is a notification message (not an auto-hide message)
                  if (txtLower.startsWith('thinking') || txtLower.includes('analyzing request')) {
                    // Check for duplicates - only update if text actually changed
                    if (currentStatus?.text !== statusText) {
                      setCurrentStatus({
                        text: statusText,
                        showSpinner: true
                      });
                    }
                    // Don't add to messages array
                    continue;
                  }
                }
                
                // First non-status event ends planning
                if (message.type !== "status" && message.type !== "status_update" && planningRef.current) {
                  planningRef.current = false;
                  if (thinkingId && thinkingStart) {
                    const elapsed = Math.max(0, Math.round((Date.now() - thinkingStart) / 1000));
                    // Batch all UI changes in one update to avoid flicker
                    setMessages(prev => {
                      const withoutThinking = prev.filter(m => !(m.type === 'status' && (m as any).message?.toLowerCase().startsWith('thinking')));
                      const withThought = withoutThinking.map(m => m.id === thinkingId ? { type: 'status', message: `Thought for ${elapsed} seconds`, id: thinkingId } as any : m);
                      return [...withThought, { type: 'progress', message: '⚙️ Doing changes...' } as any, message];
                    });
                  } else {
                    setMessages(prev => [...prev, { type: 'progress', message: '⚙️ Doing changes...' } as any, message]);
                  }
                  setThinkingId(null);
                  setThinkingStart(null);
                  // Clear status notification when non-status messages arrive
                  setCurrentStatus(null);
                } else {
                  setMessages((prev) => [...prev, message]);
                }
              }
            } catch (e) {
              // Ignore parse errors
            }
          }
        }
      }
    } catch (err: any) {
      console.error("Error generating website:", err);
      // Clear status notification on error
      setCurrentStatus(null);
      if (err?.name === 'AbortError') {
        setError(null);
      } else {
        setError(err.message || "An error occurred");
      }
      // Ensure we never leave the Thinking... status stuck on errors
      setIsGenerating(false);
      // Only clear thinking if we didn't explicitly abort
      if (err?.name !== 'AbortError') {
        // inline helper to avoid using a closed-over function after catch rebinds
        if (thinkingId) {
          const elapsed = thinkingStart ? Math.max(0, Math.round((Date.now() - thinkingStart) / 1000)) : 0;
          setMessages(prev => prev
            .map(m => m.id === thinkingId ? { type: 'status', message: `Thought for ${elapsed} seconds`, id: thinkingId } as any : m)
            .filter(m => !(m.type === 'status' && (m as any).message?.toLowerCase().startsWith('thinking')))
          );
        } else {
          setMessages(prev => prev.filter(m => !(m.type === 'status' && (m as any).message?.toLowerCase().startsWith('thinking'))));
        }
        setThinkingId(null);
        setThinkingStart(null);
        planningRef.current = false;
      }
    }
    finally {
      // Clear controller after completion
      if (abortRef.current) {
        abortRef.current = null;
      }
    }
  }, [snackId, conversationHistory, thinkingId, thinkingStart]);

  useEffect(() => {
    if (!initialPrompt) {
      router.push("/");
      return;
    }
    
    // Prevent double execution in StrictMode
    if (hasStartedRef.current) {
      return;
    }
    hasStartedRef.current = true;

    // Add initial user message and thinking state
    const tid = `thinking-${Date.now()}`;
    setThinkingId(tid);
    setThinkingStart(Date.now());
    planningRef.current = true;
    setMessages([
      { type: "progress", message: `User: ${initialPrompt}` },
      { type: "status", message: "Thinking...", id: tid }
    ]);
    setConversationHistory([{ role: "user", content: initialPrompt }]);
    
    // Classify intent for initial prompt
    const intent = classifyIntent(initialPrompt);
    console.log(`[Intent Classification] "${initialPrompt}" → ${intent}`);
    
    setIsGenerating(true);
    
    // Route based on intent
    if (intent === "code_edit") {
      callAgentAPI(initialPrompt).catch((err: any) => {
        console.error("Error with agent API:", err);
        setError(err.message || "Failed to process request");
        setIsGenerating(false);
      });
    } else {
      generateWebsite(initialPrompt).catch((err: any) => {
        console.error("Error generating website:", err);
        setError(err.message || "Failed to process request");
        setIsGenerating(false);
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPrompt, router, callAgentAPI, generateWebsite]);

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!inputMessage.trim() || isGenerating) return;

    // Clean and escape the message to prevent JSON issues
    const userMessage = inputMessage.trim();
    setInputMessage("");
    setLastUserMessage(userMessage);

    // Add user message + thinking placeholder
    const tid = `thinking-${Date.now()}`;
    setThinkingId(tid);
    setThinkingStart(Date.now());
    planningRef.current = true;
    setMessages((prev) => [...prev,
      { type: "progress", message: `User: ${userMessage}` },
      { type: "status", message: "Thinking...", id: tid }
    ]);

    // Update conversation history
    const updatedHistory = [...conversationHistory, {
      role: "user",
      content: userMessage
    }];
    setConversationHistory(updatedHistory);
    try { window.localStorage.setItem("conversationHistory", JSON.stringify(updatedHistory)); } catch {}

    // Classify intent
    const intent = classifyIntent(userMessage);
    console.log(`[Intent Classification] "${userMessage}" → ${intent}`);

    // Start generating with updated conversation
    setIsGenerating(true);
    setError(null); // Clear previous errors
    setCurrentStatus(null); // Clear previous status notifications

    try {
      // Route based on intent
      if (intent === "code_edit") {
        // Route to Claude Code Agent
        await callAgentAPI(userMessage);
      } else {
        // Route to standard chat (generate-snack)
        await generateWebsite(userMessage);
      }
    } catch (err: any) {
      console.error("Error sending message:", err);
      setError(err.message || "Failed to send message");
      setIsGenerating(false);

      // Add error message to chat
      setMessages((prev) => [...prev, {
        type: "error",
        message: `Error: ${err.message || "Failed to process your message"}`
      }]);
    }
  };
  
  const formatToolInput = (input: any) => {
    if (!input) return "";
    
    // Extract key information based on tool type
    if (input.file_path) {
      return `File: ${input.file_path}`;
    } else if (input.command) {
      return `Command: ${input.command}`;
    } else if (input.pattern) {
      return `Pattern: ${input.pattern}`;
    } else if (input.prompt) {
      return `Prompt: ${input.prompt.substring(0, 100)}...`;
    }
    
    // For other cases, show first meaningful field
    const keys = Object.keys(input);
    if (keys.length > 0) {
      const firstKey = keys[0];
      const value = input[firstKey];
      if (typeof value === 'string' && value.length > 100) {
        return `${firstKey}: ${value.substring(0, 100)}...`;
      }
      return `${firstKey}: ${value}`;
    }
    
    return JSON.stringify(input).substring(0, 100) + "...";
  };

  return (
    <main className="h-screen bg-black flex flex-col overflow-hidden relative">
      <Navbar />
      {/* Spacer for navbar */}
      <div className="h-16" />
      
      <div className="flex-1 flex overflow-hidden bg-white">
        {/* Left side - Chat */}
        <div className="w-[30%] flex flex-col border-r border-gray-200 bg-white">
          {/* Header */}
            <div className="p-4 border-b border-gray-200 bg-white">
            <div className="flex items-center justify-between mb-2">
              <div>
                <h3 className="text-gray-900 font-semibold text-sm mb-1">Chat</h3>
                  <p className="text-gray-600 text-xs">
                    {snackId ? "Conversation about your current app" : "Conversation with Claude Code"}
                  </p>
              </div>
              <div className="relative" ref={dropdownRef}>
                <button
                  onClick={() => setDropdownOpen(!dropdownOpen)}
                  className="flex items-center gap-2 px-3 py-1.5 rounded-md text-sm font-medium transition-all bg-white hover:bg-gray-50 text-gray-700"
                >
                  <span>{devMode ? 'Dev Mode' : 'Normal'}</span>
                  <svg
                    className={`w-4 h-4 transition-transform ${dropdownOpen ? 'rotate-180' : ''}`}
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                  </svg>
                </button>
                
                {dropdownOpen && (
                  <div className="absolute right-0 mt-2 w-48 bg-white rounded-lg shadow-lg border border-gray-200 z-50">
                    <div className="py-1">
                      <button
                        onClick={() => {
                          setDevMode(false);
                          setDropdownOpen(false);
                        }}
                        className={`w-full text-left px-4 py-2 text-sm flex items-center transition-colors ${
                          !devMode
                            ? 'bg-purple-50 text-purple-700 font-medium'
                            : 'text-gray-700 hover:bg-gray-50'
                        }`}
                      >
                        <span>Normal</span>
                        {!devMode && (
                          <svg className="w-4 h-4 ml-auto" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                          </svg>
                        )}
                      </button>
                      <button
                        onClick={() => {
                          setDevMode(true);
                          setDropdownOpen(false);
                        }}
                        className={`w-full text-left px-4 py-2 text-sm flex items-center transition-colors ${
                          devMode
                            ? 'bg-orange-50 text-orange-700 font-medium'
                            : 'text-gray-700 hover:bg-gray-50'
                        }`}
                      >
                        <span>Dev Mode</span>
                        {devMode && (
                          <svg className="w-4 h-4 ml-auto" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                          </svg>
                        )}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
            {devMode && (
              <div className="mt-2 px-2 py-1 bg-orange-50 border border-orange-200 rounded text-xs text-orange-700">
                Developer mode: Showing all AI steps
              </div>
            )}
          </div>
          
          {/* Messages */}
          <div className="flex-1 overflow-y-auto p-4 space-y-2 overflow-x-hidden bg-white">
            {messages.map((message, index) => {
              // Check if this is the last user message
              const isLastUserMessage = message.type === "progress" && 
                message.message?.startsWith('User:') &&
                !messages.slice(index + 1).some(m => 
                  m.type === "progress" && m.message?.startsWith('User:')
                );
              
              return (
              <div key={message.id || index}>
                {/* Filter out status_update and status notification messages - they're handled by currentStatus */}
                {(message.type === "status_update" || 
                  (message.type === "status" && (
                    (message.message || '').toLowerCase().startsWith('thinking') ||
                    (message.message || '').toLowerCase().includes('analyzing request')
                  ))) ? null : (
                  <>

                {message.type === "final_summary" && (
                  <div className="rounded-lg p-4 bg-white/70">
                    <div className="flex flex-col gap-2">
                      <div className="flex items-center gap-2">
                        <img src="/black-logo-icon.png" alt="Dektra" className="w-5 h-5 flex-shrink-0" />
                        <img src="/dektra-ai-logo-chat.png" alt="Dektra AI" className="h-4 object-contain" />
                        <span className="text-xs text-black bg-[#f2f2f2] px-2 py-0.5 rounded">AI Assistant</span>
                      </div>
                      <div className="text-black text-sm leading-relaxed font-normal whitespace-pre-wrap break-words">
                        {message.message?.split('\n').map((line: string, idx: number) => {
                          // Check if line contains a preview URL
                          const urlMatch = line.match(/(https?:\/\/[^\s]+)/);
                          if (urlMatch && (line.includes('Web Preview') || line.includes('preview'))) {
                            const url = urlMatch[1];
                            const beforeUrl = line.substring(0, line.indexOf(url));
                            const afterUrl = line.substring(line.indexOf(url) + url.length);
                            return (
                              <div key={idx} className="flex flex-col gap-2 mt-2">
                                <span>{beforeUrl}</span>
                                <a
                                  href={url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm font-medium transition-colors w-fit"
                                >
                                  <span>🌐 Open Preview</span>
                                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                                  </svg>
                                </a>
                                <span className="text-xs text-gray-600 break-all">{url}</span>
                                {afterUrl && <span>{afterUrl}</span>}
                              </div>
                            );
                          }
                          return <div key={idx}>{line}</div>;
                        })}
                      </div>
                    </div>
                  </div>
                )}

                {message.type === "claude_message" && devMode && (
                  <div className="bg-gradient-to-r from-purple-50 to-blue-50 rounded-lg p-4 border border-purple-200">
                    <div className="flex items-center gap-2 mb-2">
                      <div className="w-6 h-6 bg-gradient-to-r from-purple-600 to-blue-600 rounded-full flex items-center justify-center">
                        <svg className="w-4 h-4 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                        </svg>
                      </div>
                      <span className="text-purple-700 font-medium text-sm">Claude Code SDK</span>
                    </div>
                    <p className="text-gray-800 text-sm whitespace-pre-wrap break-words">{message.content}</p>
                  </div>
                )}
                
                {message.type === "tool_use" && devMode && (
                  <div className="bg-gray-50 rounded-lg p-3 border border-gray-200 overflow-hidden">
                    <div className="flex items-start gap-2 text-sm">
                      <span className="text-blue-600 flex-shrink-0">🔧 {message.name}</span>
                      <span className="text-gray-700 break-all">{formatToolInput(message.input)}</span>
                    </div>
                  </div>
                )}
                
                {message.type === "progress" && (devMode || message.message?.startsWith('User:')) && (
                  message.message?.startsWith('User:') ? (
                    <div className="flex justify-end">
                      <div className="bg-[#f2f2f2] rounded-lg p-4 text-[#18191b] font-normal text-[14px] max-w-[80%] text-sm break-words relative">
                    {message.message.replace('User:', '').trim()}
                    <button
                      type="button"
                      onClick={() => {
                        const text = message.message?.replace('User:', '').trim() || '';
                        navigator.clipboard.writeText(text).catch(() => {});
                      }}
                      className="absolute top-2 right-2 text-gray-500 hover:text-gray-700"
                      aria-label="Copy message"
                      title="Copy"
                    >
                      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
                      </svg>
                    </button>
                  </div>
                    </div>
                  ) : (
                    <div className={`text-sm break-words ${
                      message.message?.startsWith('✓')
                        ? 'text-green-600 font-medium'
                        : message.message?.startsWith('⚙️')
                        ? 'text-blue-600 flex items-center gap-2'
                        : 'text-gray-600 text-xs'
                    }`}>
                      {message.message?.startsWith('⚙️') ? (
                        <>
                          <div className="animate-spin rounded-full h-3 w-3 border-b-2 border-blue-600"></div>
                    {message.message}
                        </>
                      ) : (
                        message.message
                      )}
                    </div>
                  )
                )}

                {message.type === "error" && (
                  <div className="bg-red-50 border border-red-200 rounded-lg p-3">
                    <p className="text-red-600 text-sm">{message.message}</p>
                  </div>
                )}

                {message.type === "activity" && message.activityContent && (
                  <div className="inline-flex items-center gap-2 rounded-lg px-3 py-2 bg-gray-50 border border-gray-200 animate-fade-in">
                    {/* Icon */}
                    <div className="flex-shrink-0">
                      {message.activityContent.status === "in_progress" ? (
                        <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-blue-600" />
                      ) : message.activityContent.status === "completed" ? (
                        <svg className="w-4 h-4 text-green-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                        </svg>
                      ) : (
                        <svg className="w-4 h-4 text-red-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                        </svg>
                      )}
                    </div>
                    {/* Message with markdown support for bold */}
                    <span className="text-sm text-gray-700 break-words" style={{ fontFamily: 'Inter, sans-serif' }}>
                      {message.activityContent.message.split('**').map((part, i) => 
                        i % 2 === 1 ? <strong key={i}>{part}</strong> : part
                      )}
                    </span>
                  </div>
                )}

                {message.type === "file_action" && (
                  <div className="inline-block rounded-lg p-3 bg-white/80 border border-gray-200 shadow-sm animate-fade-in">
                    <div className="flex items-start gap-2">
                      <img 
                        src="/file-icon.svg" 
                        alt="File" 
                        className="w-4 h-4 flex-shrink-0 mt-0.5"
                      />
                      <div className="flex flex-col">
                        <span className="text-sm font-medium break-all" style={{ color: '#414243', fontFamily: 'Inter, sans-serif' }}>
                          {message.action === "create" ? "Creating" : message.action === "edit" ? "Editing" : "Viewing"} {(message.file || '').replace(/\\/g, '/')}
                        </span>
                        <span className="text-xs break-all mt-1" style={{ color: '#9E9FA0', fontFamily: 'Inter, sans-serif', fontWeight: 400 }}>
                          {(message.file || '').replace(/\\/g, '/')}
                        </span>
                      </div>
                    </div>
                  </div>
                )}
                  </>
                )}
                
                {/* Show TypingIndicator right after the last user message, only when Claude Code SDK is working */}
                {isLastUserMessage && isGenerating && currentStatus && (
                  <div className="mt-4">
                    <TypingIndicator 
                      text={currentStatus.text} 
                      showSpinner={currentStatus.showSpinner !== false}
                    />
                  </div>
                )}
              </div>
            );
            })}
            
            {isGenerating && devMode && (
              <div className="flex items-center gap-2 text-gray-600">
                <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-gray-600"></div>
                <span>Working...</span>
              </div>
            )}

            {/* Removed duplicate Normal-mode loader; status messages now appear in both modes */}
            
            {error && (
              <div className="bg-red-50 border border-red-200 rounded-lg p-4 flex items-center justify-between gap-3">
                <p className="text-red-600">{error}</p>
                {lastUserMessage && (
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setIsGenerating(true);
                      generateWebsite(lastUserMessage);
                    }}
                    className="px-3 py-1.5 text-sm bg-red-600 text-white rounded hover:bg-red-700"
                  >
                    Retry
                  </button>
                )}
              </div>
            )}
            
            <div ref={messagesEndRef} />
          </div>
          
          {/* Bottom input area */}
          <div className="p-4 border-t border-gray-200 bg-white">
            <form onSubmit={handleSendMessage} className="flex items-center gap-2">
              <input
                type="text"
                placeholder="Continue the conversation..."
                value={inputMessage}
                onChange={(e) => setInputMessage(e.target.value)}
                className="flex-1 px-4 py-2 bg-white text-gray-900 rounded-lg border border-gray-300 focus:outline-none focus:border-purple-500 focus:ring-1 focus:ring-purple-500"
                disabled={isGenerating}
              />
              {isGenerating ? (
                <button
                  type="button"
                  onClick={() => { abortRef.current?.abort(); setIsGenerating(false); }}
                  className="px-4 py-2 bg-gray-200 text-gray-800 rounded-lg hover:bg-gray-300"
                >
                  Stop
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={!inputMessage.trim()}
                  className="px-4 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
                  </svg>
                </button>
              )}
            </form>
          </div>
        </div>
        
        {/* Right side - Mobile Preview */}
        <div className="w-[70%] bg-white flex items-center justify-center">
          {!snackUrl && isGenerating && (
            <div className="text-center">
              <div className="w-16 h-16 bg-gray-100 rounded-2xl flex items-center justify-center mb-4 mx-auto">
                <div className="w-12 h-12 bg-gray-200 rounded-xl animate-pulse"></div>
              </div>
              <p className="text-gray-700">Generating your app...</p>
              <p className="text-gray-600 text-sm mt-2">This takes about 30 seconds</p>
            </div>
          )}

          {snackUrl && (
            <div className="flex gap-6 w-full h-full p-6">
              {/* Left: QR Code */}
              <div className="w-80 flex-shrink-0 flex flex-col gap-4">
                {/* QR Code Card */}
                {qrCodeUrl && (
                  <div className="bg-white rounded-2xl p-6 shadow-lg">
                    <img
                      src={qrCodeUrl}
                      alt="Scan with Expo Go"
                      className="w-full h-auto"
                      onError={(e) => {
                        // Fallback if QR API fails
                        e.currentTarget.src = `https://api.qrserver.com/v1/create-qr-code/?size=300x300&data=${encodeURIComponent(snackUrl)}`;
                      }}
                    />
                    <p className="text-center text-gray-800 font-semibold mt-4 mb-2">
                      📱 Scan with Expo Go
                    </p>
                    <div className="flex gap-3 justify-center text-xs">
                      <a
                        href="https://apps.apple.com/app/expo-go/id982107779"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-blue-600 hover:underline"
                      >
                        iOS
                      </a>
                      <a
                        href="https://play.google.com/store/apps/details?id=host.exp.exponent"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-blue-600 hover:underline"
                      >
                        Android
                      </a>
                    </div>
                  </div>
                )}

                {/* Info Card */}
                <div className="bg-gray-900 rounded-lg p-4 border border-gray-800">
                  <div className="flex items-center gap-2 mb-3">
                    <div className="w-8 h-8 bg-green-500 rounded-full flex items-center justify-center">
                      <svg className="w-5 h-5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                      </svg>
                    </div>
                    <span className="text-white font-semibold">Generated!</span>
                  </div>
                  <p className="text-gray-400 text-sm mb-2">
                    ✅ Code saved in <span className="font-mono text-gray-300">generated-apps/</span>
                  </p>
                  <a
                    href={snackUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-blue-400 text-sm hover:underline block mt-2"
                  >
                    Open in Snack Editor →
                  </a>
                </div>
              </div>

              {/* Right: Embedded Snack Preview */}
              <div className="flex-1 flex flex-col">
                <div className="bg-gray-900 rounded-lg overflow-hidden border border-gray-800 flex-1 flex flex-col">
                  <div className="bg-gray-800 px-4 py-3 flex items-center justify-between">
                    <span className="text-gray-300 text-sm font-medium">📱 Live Preview</span>
                    <a
                      href={snackUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-blue-400 text-sm hover:underline"
                    >
                      Open Fullscreen →
                    </a>
                  </div>
                  <div className="flex-1 bg-white">
                    <iframe
                      src={`${snackUrl}/embed`}
                      className="w-full h-full border-0"
                      title="Expo Snack Preview"
                      allow="accelerometer; camera; geolocation; microphone; payment"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {!snackUrl && !isGenerating && (
            <div className="text-center">
              <div className="w-[375px] h-[812px] border-2 border-dashed border-gray-300 rounded-[60px] flex items-center justify-center">
                <div>
                  <svg className="w-24 h-24 mx-auto mb-4 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 18h.01M8 21h8a2 2 0 002-2V5a2 2 0 00-2-2H8a2 2 0 00-2 2v14a2 2 0 002 2z" />
                  </svg>
                  <p className="text-gray-500">Your app preview will appear here</p>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      <style jsx global>{`
        @keyframes breathPulse {
          0% { transform: scale(0.9200); opacity: 0.6000; }
          1% { transform: scale(0.9220); opacity: 0.6040; }
          2% { transform: scale(0.9240); opacity: 0.6080; }
          3% { transform: scale(0.9260); opacity: 0.6120; }
          4% { transform: scale(0.9280); opacity: 0.6160; }
          5% { transform: scale(0.9300); opacity: 0.6200; }
          6% { transform: scale(0.9320); opacity: 0.6240; }
          7% { transform: scale(0.9340); opacity: 0.6280; }
          8% { transform: scale(0.9360); opacity: 0.6320; }
          9% { transform: scale(0.9380); opacity: 0.6360; }
          10% { transform: scale(0.9400); opacity: 0.6400; }
          11% { transform: scale(0.9420); opacity: 0.6440; }
          12% { transform: scale(0.9440); opacity: 0.6480; }
          13% { transform: scale(0.9460); opacity: 0.6520; }
          14% { transform: scale(0.9480); opacity: 0.6560; }
          15% { transform: scale(0.9500); opacity: 0.6600; }
          16% { transform: scale(0.9520); opacity: 0.6640; }
          17% { transform: scale(0.9540); opacity: 0.6680; }
          18% { transform: scale(0.9560); opacity: 0.6720; }
          19% { transform: scale(0.9580); opacity: 0.6760; }
          20% { transform: scale(0.9600); opacity: 0.6800; }
          21% { transform: scale(0.9620); opacity: 0.6840; }
          22% { transform: scale(0.9640); opacity: 0.6880; }
          23% { transform: scale(0.9660); opacity: 0.6920; }
          24% { transform: scale(0.9680); opacity: 0.6960; }
          25% { transform: scale(0.9700); opacity: 0.7000; }
          26% { transform: scale(0.9720); opacity: 0.7040; }
          27% { transform: scale(0.9740); opacity: 0.7080; }
          28% { transform: scale(0.9760); opacity: 0.7120; }
          29% { transform: scale(0.9780); opacity: 0.7160; }
          30% { transform: scale(0.9800); opacity: 0.7200; }
          31% { transform: scale(0.9820); opacity: 0.7240; }
          32% { transform: scale(0.9840); opacity: 0.7280; }
          33% { transform: scale(0.9860); opacity: 0.7320; }
          34% { transform: scale(0.9880); opacity: 0.7360; }
          35% { transform: scale(0.9900); opacity: 0.7400; }
          36% { transform: scale(0.9920); opacity: 0.7440; }
          37% { transform: scale(0.9940); opacity: 0.7480; }
          38% { transform: scale(0.9960); opacity: 0.7520; }
          39% { transform: scale(0.9980); opacity: 0.7560; }
          40% { transform: scale(1.0000); opacity: 0.7600; }
          41% { transform: scale(1.0020); opacity: 0.7640; }
          42% { transform: scale(1.0040); opacity: 0.7680; }
          43% { transform: scale(1.0060); opacity: 0.7720; }
          44% { transform: scale(1.0080); opacity: 0.7760; }
          45% { transform: scale(1.0100); opacity: 0.7800; }
          46% { transform: scale(1.0120); opacity: 0.7840; }
          47% { transform: scale(1.0140); opacity: 0.7880; }
          48% { transform: scale(1.0160); opacity: 0.7920; }
          49% { transform: scale(1.0180); opacity: 0.7960; }
          50% { transform: scale(1.0200); opacity: 0.8000; }
          51% { transform: scale(1.0220); opacity: 0.8040; }
          52% { transform: scale(1.0240); opacity: 0.8080; }
          53% { transform: scale(1.0260); opacity: 0.8120; }
          54% { transform: scale(1.0280); opacity: 0.8160; }
          55% { transform: scale(1.0300); opacity: 0.8200; }
          56% { transform: scale(1.0320); opacity: 0.8240; }
          57% { transform: scale(1.0340); opacity: 0.8280; }
          58% { transform: scale(1.0360); opacity: 0.8320; }
          59% { transform: scale(1.0380); opacity: 0.8360; }
          60% { transform: scale(1.0400); opacity: 0.8400; }
          61% { transform: scale(1.0420); opacity: 0.8440; }
          62% { transform: scale(1.0440); opacity: 0.8480; }
          63% { transform: scale(1.0460); opacity: 0.8520; }
          64% { transform: scale(1.0480); opacity: 0.8560; }
          65% { transform: scale(1.0500); opacity: 0.8600; }
          66% { transform: scale(1.0520); opacity: 0.8640; }
          67% { transform: scale(1.0540); opacity: 0.8680; }
          68% { transform: scale(1.0560); opacity: 0.8720; }
          69% { transform: scale(1.0580); opacity: 0.8760; }
          70% { transform: scale(1.0600); opacity: 0.8800; }
          71% { transform: scale(1.0620); opacity: 0.8840; }
          72% { transform: scale(1.0640); opacity: 0.8880; }
          73% { transform: scale(1.0660); opacity: 0.8920; }
          74% { transform: scale(1.0680); opacity: 0.8960; }
          75% { transform: scale(1.0700); opacity: 0.9000; }
          76% { transform: scale(1.0720); opacity: 0.9040; }
          77% { transform: scale(1.0740); opacity: 0.9080; }
          78% { transform: scale(1.0760); opacity: 0.9120; }
          79% { transform: scale(1.0780); opacity: 0.9160; }
          80% { transform: scale(1.0800); opacity: 0.9200; }
          81% { transform: scale(1.0820); opacity: 0.9240; }
          82% { transform: scale(1.0840); opacity: 0.9280; }
          83% { transform: scale(1.0860); opacity: 0.9320; }
          84% { transform: scale(1.0880); opacity: 0.9360; }
          85% { transform: scale(1.0900); opacity: 0.9400; }
          86% { transform: scale(1.0920); opacity: 0.9440; }
          87% { transform: scale(1.0940); opacity: 0.9480; }
          88% { transform: scale(1.0960); opacity: 0.9520; }
          89% { transform: scale(1.0980); opacity: 0.9560; }
          90% { transform: scale(1.1000); opacity: 0.9600; }
          91% { transform: scale(1.1020); opacity: 0.9640; }
          92% { transform: scale(1.1040); opacity: 0.9680; }
          93% { transform: scale(1.1060); opacity: 0.9720; }
          94% { transform: scale(1.1080); opacity: 0.9760; }
          95% { transform: scale(1.1100); opacity: 0.9800; }
          96% { transform: scale(1.1120); opacity: 0.9840; }
          97% { transform: scale(1.1140); opacity: 0.9880; }
          98% { transform: scale(1.1160); opacity: 0.9920; }
          99% { transform: scale(1.1180); opacity: 0.9960; }
          100% { transform: scale(1.1200); opacity: 1.0000; }
        }
        .breath-anim {
          display: inline-block;
          transform-origin: center center;
          animation-name: breathPulse;
          animation-duration: 0.8s;
          animation-timing-function: linear;
          animation-iteration-count: infinite;
          animation-direction: alternate;
          will-change: transform, opacity;
          transform: translateZ(0);
        }
        @media (prefers-reduced-motion: reduce) {
          .breath-anim { animation: none; }
        }
        
        @keyframes fadeOutUp {
          from {
            opacity: 1;
            transform: translateY(0);
          }
          to {
            opacity: 0;
            transform: translateY(-10px);
          }
        }
        
        @keyframes fadeIn {
          from {
            opacity: 0;
            transform: translateY(10px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }
        
        .typing-text-fade-out-up {
          animation: fadeOutUp 0.2s ease-out forwards;
        }
        
        .typing-text-fade-in {
          animation: fadeIn 0.2s ease-out forwards;
        }
        
        @keyframes fadeInSlide {
          from { opacity: 0; transform: translateY(8px); }
          to { opacity: 1; transform: translateY(0); }
        }
        .animate-fade-in {
          animation: fadeInSlide 0.3s ease-out forwards;
        }
      `}</style>
    </main>
  );
}