"use client";

import { useEffect, useRef, useState } from "react";
import { Moon, Sun, Sparkles, Menu } from "lucide-react";
import { useTheme } from "next-themes";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { ChatMessage } from "@/components/chat-message";
import { ChatInput } from "@/components/chat-input";
import { ThreadSidebar } from "@/components/thread-sidebar";
import { ConfigSettings } from "@/components/config-settings";
import { ErrorBoundary } from "@/components/error-boundary";
import { ExportConversation } from "@/components/export-conversation";
import { ResearchProgress, type ResearchStage } from "@/components/research-progress";
import { ConversationSearch } from "@/components/conversation-search";
import { useAppStore } from "@/store/app-store";
import { useNetworkStatus } from "@/hooks/use-network-status";
import {
  createLangGraphClient,
  createThread,
  streamMessage,
  loadThreadMessages,
  getServerThreads,
  deleteThread as deleteThreadApi,
  LANGGRAPH_API_URL,
  LANGGRAPH_ASSISTANT_ID,
} from "@/lib/langgraph";

export default function Home() {
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const scrollRef = useRef<HTMLDivElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const [streamingContent, setStreamingContent] = useState<string>("");
  const updateTimerRef = useRef<NodeJS.Timeout | null>(null);
  const [researchStage, setResearchStage] = useState<ResearchStage | null>(null);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<number[]>([]);
  const [currentSearchIndex, setCurrentSearchIndex] = useState(0);
  const { isOnline, wasOffline} = useNetworkStatus();
  const sourcesRef = useRef<Map<string, { title: string; url: string; snippet?: string }>>(new Map());

  const {
    messages,
    isStreaming,
    currentThreadId,
    threads,
    serverThreadsLoaded,
    apiUrl,
    assistantId,
    apiKey,
    getActiveParams,
    setMessages,
    addMessage,
    updateLastAssistantMessage,
    setIsStreaming,
    setCurrentThreadId,
    setThreads,
    addThread,
    deleteThread,
    updateThreadMetadata,
    setServerThreadsLoaded,
    setUseQuickMode,
    reset,
  } = useAppStore();

  useEffect(() => setMounted(true), []);

  // Network status notifications
  useEffect(() => {
    if (!mounted) return;

    if (!isOnline) {
      toast.error("네트워크 연결이 끊어졌습니다", {
        description: "인터넷 연결을 확인해주세요",
      });
    } else if (wasOffline) {
      toast.success("네트워크 연결이 복구되었습니다");
    }
  }, [isOnline, wasOffline, mounted]);

  // Keyboard shortcut for search (Cmd+F / Ctrl+F)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "f") {
        e.preventDefault();
        setIsSearchOpen(true);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  // Search handler
  const handleSearch = (query: string) => {
    setSearchQuery(query);

    if (!query.trim()) {
      setSearchResults([]);
      setCurrentSearchIndex(0);
      return;
    }

    // Find all message indices that contain the search query
    const results: number[] = [];
    messages.forEach((message, index) => {
      if (message.content.toLowerCase().includes(query.toLowerCase())) {
        results.push(index);
      }
    });

    setSearchResults(results);
    setCurrentSearchIndex(0);
  };

  // Navigate to next search result
  const handleNextResult = () => {
    if (searchResults.length > 0) {
      setCurrentSearchIndex((prev) => (prev + 1) % searchResults.length);
    }
  };

  // Navigate to previous search result
  const handlePreviousResult = () => {
    if (searchResults.length > 0) {
      setCurrentSearchIndex((prev) =>
        prev === 0 ? searchResults.length - 1 : prev - 1
      );
    }
  };

  // Close search
  const handleCloseSearch = () => {
    setIsSearchOpen(false);
    setSearchQuery("");
    setSearchResults([]);
    setCurrentSearchIndex(0);
  };

  // Handle message edit
  const handleEditMessage = async (messageIndex: number, newContent: string) => {
    // Remove messages after the edited message
    const updatedMessages = messages.slice(0, messageIndex);

    // Update the messages state
    setMessages(updatedMessages);

    // Resend the edited message
    await handleSendMessage(newContent);
  };

  // Load server threads on mount
  useEffect(() => {
    const loadThreads = async () => {
      if (serverThreadsLoaded) return;

      try {
        const client = createLangGraphClient(apiUrl || LANGGRAPH_API_URL, apiKey);
        const serverThreads = await getServerThreads(
          client,
          assistantId || LANGGRAPH_ASSISTANT_ID
        );

        const threadsMap: Record<string, any> = {};
        for (const thread of serverThreads) {
          const msgs = await loadThreadMessages(client, thread.thread_id);
          threadsMap[thread.thread_id] = {
            title: msgs[0]?.content.slice(0, 30) + "..." || "새 대화",
            created_at: thread.created_at || new Date().toISOString(),
            message_count: msgs.length,
            messages: msgs,
          };
        }
        setThreads(threadsMap);
        setServerThreadsLoaded(true);
      } catch (error) {
        console.error("Failed to load threads:", error);
      }
    };

    loadThreads();
  }, [serverThreadsLoaded]);

  // Auto-scroll to bottom
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  // Handle thread selection
  const handleThreadSelect = async (threadId: string) => {
    if (threadId === currentThreadId) return;

    try {
      const client = createLangGraphClient(apiUrl || LANGGRAPH_API_URL, apiKey);
      const msgs = await loadThreadMessages(client, threadId);
      setMessages(msgs);
      setCurrentThreadId(threadId);
    } catch (error) {
      console.error("Failed to load thread:", error);
      toast.error("대화 불러오기 실패");
    }
  };

  // Handle thread deletion
  const handleThreadDelete = async (threadId: string) => {
    try {
      const client = createLangGraphClient(apiUrl || LANGGRAPH_API_URL, apiKey);
      const success = await deleteThreadApi(client, threadId);

      if (success) {
        deleteThread(threadId);
        toast.success("대화가 삭제되었습니다");
      } else {
        toast.error("대화 삭제 실패");
      }
    } catch (error) {
      console.error("Failed to delete thread:", error);
      toast.error("대화 삭제 중 오류 발생");
    }
  };

  // Handle new thread
  const handleNewThread = () => {
    reset();
    setUseQuickMode(false);
    toast.success("새 대화를 시작합니다");
  };

  const handleStopGeneration = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
      setIsStreaming(false);
      toast.info("응답 생성이 중단되었습니다");
    }
  };

  // Extract sources from various data structures
  const extractSourcesFromData = (data: any) => {
    if (!data || typeof data !== "object") return;

    try {
      // Recursively search for source-like data
      const traverse = (obj: any, depth = 0) => {
        if (depth > 5) return; // Prevent infinite recursion

        if (Array.isArray(obj)) {
          obj.forEach(item => traverse(item, depth + 1));
          return;
        }

        if (typeof obj !== "object" || obj === null) return;

        // Look for URL patterns
        if (obj.url && typeof obj.url === "string") {
          const url = obj.url;
          const title = obj.title || obj.name || obj.label || extractDomainFromUrl(url);
          const snippet = obj.snippet || obj.description || obj.summary || undefined;

          sourcesRef.current.set(url, { url, title, snippet });
        }

        // Look for common search result structures
        if (obj.results && Array.isArray(obj.results)) {
          obj.results.forEach((result: any) => {
            if (result.url) {
              const url = result.url;
              const title = result.title || result.name || extractDomainFromUrl(url);
              const snippet = result.snippet || result.description || undefined;
              sourcesRef.current.set(url, { url, title, snippet });
            }
          });
        }

        // Look for tool calls
        if (obj.tool_calls && Array.isArray(obj.tool_calls)) {
          obj.tool_calls.forEach((call: any) => traverse(call.args, depth + 1));
        }

        // Look for messages with tool calls
        if (obj.messages && Array.isArray(obj.messages)) {
          obj.messages.forEach((msg: any) => traverse(msg, depth + 1));
        }

        // Continue traversing
        Object.values(obj).forEach(value => {
          if (typeof value === "object" && value !== null) {
            traverse(value, depth + 1);
          }
        });
      };

      traverse(data);
    } catch (error) {
      console.error("Error extracting sources:", error);
    }
  };

  // Extract domain from URL for fallback title
  const extractDomainFromUrl = (url: string): string => {
    try {
      const urlObj = new URL(url);
      return urlObj.hostname.replace(/^www\./, '');
    } catch {
      return url;
    }
  };

  const handleSendMessage = async (content: string) => {
    const startTime = Date.now();
    // Create new AbortController for this request
    abortControllerRef.current = new AbortController();

    try {
      setIsStreaming(true);

      // Add user message
      addMessage({ role: "user", content });

      // Initialize streaming state
      setStreamingContent("");
      setResearchStage({ stage: "planning", message: "리서치 계획을 수립하고 있습니다..." });
      let bufferContent = "";
      sourcesRef.current.clear(); // Clear sources for new message

      // Create thread if needed
      const client = createLangGraphClient(apiUrl || LANGGRAPH_API_URL, apiKey);
      let threadId = currentThreadId;

      if (!threadId) {
        const thread = await createThread(client);
        if (!thread) {
          toast.error("Failed to create thread");
          setIsStreaming(false);
          return;
        }
        threadId = thread.thread_id;
        setCurrentThreadId(threadId);
      }

      // Update thread metadata
      updateThreadMetadata(threadId, "user", content);

      // Stream response
      const activeParams = getActiveParams();

      // Debug: Log active parameters
      console.log("🔍 Active Parameters:", activeParams);
      console.log("⚡ Quick Mode:", useAppStore.getState().useQuickMode);
      console.log("📝 Existing messages count:", messages.length);
      console.log("🆔 Thread ID:", threadId);

      const stream = streamMessage(
        client,
        threadId,
        assistantId || LANGGRAPH_ASSISTANT_ID,
        content,
        messages,
        activeParams
      );

      // Debounced update function
      const scheduleUpdate = (newContent: string) => {
        bufferContent = newContent;

        // Clear existing timer
        if (updateTimerRef.current) {
          clearTimeout(updateTimerRef.current);
        }

        // Schedule new update
        updateTimerRef.current = setTimeout(() => {
          setStreamingContent(bufferContent);
        }, 150); // Update every 150ms
      };

      try {
        for await (const chunk of stream) {
          // Check if aborted
          if (abortControllerRef.current?.signal.aborted) {
            break;
          }

          // Update research stage based on event metadata
          if (chunk.event === "metadata" || chunk.event === "updates") {
            const metadata = chunk.data;

            // Try to extract stage information and sources from metadata
            if (metadata && typeof metadata === "object") {
              const metadataStr = JSON.stringify(metadata).toLowerCase();

              if (metadataStr.includes("research") || metadataStr.includes("search")) {
                setResearchStage({
                  stage: "researching",
                  message: "웹 리서치를 진행하고 있습니다...",
                });
              } else if (metadataStr.includes("analyz")) {
                setResearchStage({
                  stage: "analyzing",
                  message: "수집된 정보를 분석하고 있습니다...",
                });
              } else if (metadataStr.includes("writ") || metadataStr.includes("generat")) {
                setResearchStage({
                  stage: "writing",
                  message: "최종 답변을 작성하고 있습니다...",
                });
              }

              // Extract sources from metadata/updates
              extractSourcesFromData(metadata);
            }
          }

          // Handle different chunk types
          if (chunk.event === "messages/partial") {
            const message = chunk.data?.[0];
            if (message?.content && typeof message.content === "string") {
              setResearchStage({
                stage: "writing",
                message: "답변을 생성하고 있습니다...",
              });
              scheduleUpdate(message.content);
            }
            // Extract sources from message data
            if (message) {
              extractSourcesFromData(message);
            }
          } else if (chunk.event === "values") {
            const msgs = chunk.data?.messages || [];
            const lastMsg = msgs[msgs.length - 1];
            if (lastMsg?.content) {
              scheduleUpdate(lastMsg.content);
            }
            // Extract sources from all messages in values
            msgs.forEach((msg: any) => extractSourcesFromData(msg));

            // Also check the entire chunk data for sources
            extractSourcesFromData(chunk.data);
          }

          // Log chunk for debugging (remove this after testing)
          if (chunk.event !== "messages/partial") {
            console.log("📦 Chunk event:", chunk.event, "data:", chunk.data);
          }
        }

        // Clear any pending timer
        if (updateTimerRef.current) {
          clearTimeout(updateTimerRef.current);
          updateTimerRef.current = null;
        }

        // Final update with buffered content
        if (bufferContent) {
          setStreamingContent(bufferContent);
        }
      } catch (streamError) {
        // If it's not an abort error, re-throw
        if (!abortControllerRef.current?.signal.aborted) {
          throw streamError;
        }
      }

      // Calculate duration and save final message to store
      const duration = Date.now() - startTime;
      if (bufferContent) {
        // Clear streaming state
        setStreamingContent("");

        // Collect sources
        const sources = Array.from(sourcesRef.current.values());

        // Add assistant message with duration and sources
        addMessage({
          role: "assistant",
          content: bufferContent,
          duration,
          sources: sources.length > 0 ? sources : undefined
        });
        updateThreadMetadata(threadId, "assistant", bufferContent);
      }
    } catch (error) {
      console.error("Error sending message:", error);
      if (!abortControllerRef.current?.signal.aborted) {
        let errorMessage = "메시지 전송 중 오류가 발생했습니다";
        let errorDescription = "잠시 후 다시 시도해주세요";

        if (error instanceof Error) {
          // Network error
          if (!navigator.onLine) {
            errorMessage = "네트워크 연결이 끊어졌습니다";
            errorDescription = "인터넷 연결을 확인해주세요";
          }
          // Timeout error
          else if (error.message.includes("timeout") || error.message.includes("timed out")) {
            errorMessage = "요청 시간이 초과되었습니다";
            errorDescription = "서버 응답이 지연되고 있습니다. 다시 시도해주세요";
          }
          // API error
          else if (error.message.includes("404")) {
            errorMessage = "서버를 찾을 수 없습니다";
            errorDescription = "LangGraph 서버가 실행 중인지 확인해주세요";
          }
          else if (error.message.includes("500") || error.message.includes("503")) {
            errorMessage = "서버 오류가 발생했습니다";
            errorDescription = "서버에 일시적인 문제가 있습니다";
          }
          // Authentication error
          else if (error.message.includes("401") || error.message.includes("403")) {
            errorMessage = "인증 오류가 발생했습니다";
            errorDescription = "API 키를 확인해주세요";
          }
        }

        toast.error(errorMessage, {
          description: errorDescription,
          action: {
            label: "다시 시도",
            onClick: () => handleSendMessage(content),
          },
        });
      }
    } finally {
      // Cleanup
      if (updateTimerRef.current) {
        clearTimeout(updateTimerRef.current);
        updateTimerRef.current = null;
      }
      setStreamingContent("");
      setResearchStage(null);
      abortControllerRef.current = null;
      setIsStreaming(false);
    }
  };

  if (!mounted) return null;

  return (
    <ErrorBoundary>
      {/* Conversation Search */}
      <ConversationSearch
        isOpen={isSearchOpen}
        onClose={handleCloseSearch}
        onSearch={handleSearch}
        currentIndex={currentSearchIndex}
        totalResults={searchResults.length}
        onNext={handleNextResult}
        onPrevious={handlePreviousResult}
      />

      <div className="flex h-screen bg-background">
      {/* Sidebar */}
      {sidebarOpen && (
        <div className="w-80 flex-shrink-0">
          <ThreadSidebar
            threads={threads}
            currentThreadId={currentThreadId}
            onThreadSelect={handleThreadSelect}
            onThreadDelete={handleThreadDelete}
            onNewThread={handleNewThread}
          />
        </div>
      )}

      {/* Main Content */}
      <div className="flex flex-col flex-1">
        {/* Header */}
        <header className="border-b border-border bg-card/50 backdrop-blur-xl flex-shrink-0 shadow-sm">
          <div className="w-full px-6 py-5 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setSidebarOpen(!sidebarOpen)}
                className="rounded-lg"
              >
                <Menu className="h-5 w-5" />
              </Button>
              <div className="space-y-1 fade-in">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-5 w-5 text-primary" />
                  <h1 className="text-2xl font-bold text-foreground tracking-tight">
                    AI Research Agent
                  </h1>
                </div>
                <p className="text-sm text-muted-foreground leading-relaxed font-normal">
                  LangGraph 기반 심층 리서치 워크스페이스
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <ExportConversation
                messages={messages}
                threadTitle={currentThreadId ? threads[currentThreadId]?.title : "새 대화"}
              />
              <ConfigSettings />
              <Button
                variant="outline"
                size="icon"
                onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
                className="rounded-full"
              >
                {theme === "dark" ? (
                  <Sun className="h-5 w-5" />
                ) : (
                  <Moon className="h-5 w-5" />
                )}
              </Button>
            </div>
          </div>
        </header>

      {/* Messages Area */}
      <ScrollArea ref={scrollRef} className="flex-1">
        <div className="max-w-4xl mx-auto px-6 py-8 space-y-6">
          {/* Research Progress Indicator */}
          {researchStage && <ResearchProgress researchStage={researchStage} />}

          {messages.length === 0 && !streamingContent ? (
            <div className="flex flex-col items-center justify-center h-full min-h-[400px] text-center space-y-4 fade-in">
              <div className="rounded-full bg-primary/10 p-6">
                <Sparkles className="h-12 w-12 text-primary" />
              </div>
              <h2 className="text-2xl font-semibold text-foreground">
                무엇을 도와드릴까요?
              </h2>
              <p className="text-muted-foreground max-w-md">
                궁금한 것을 물어보세요. AI가 깊이 있는 리서치를 통해 답변해드립니다.
              </p>
            </div>
          ) : (
            <>
              {messages.map((message, index) => (
                <div key={`${message.role}-${index}`} className="fade-in">
                  <ChatMessage
                    message={message}
                    isEditable={message.role === "user" && index === messages.length - 2}
                    onEdit={(newContent) => handleEditMessage(index, newContent)}
                  />
                </div>
              ))}
              {streamingContent && (
                <div className="fade-in">
                  <ChatMessage
                    message={{
                      role: "assistant",
                      content: streamingContent
                    }}
                  />
                </div>
              )}
            </>
          )}
        </div>
      </ScrollArea>

        {/* Input Area */}
        <div className="border-t border-border bg-background/80 backdrop-blur-xl flex-shrink-0 shadow-lg">
          <div className="max-w-4xl mx-auto px-6 py-6">
            <ChatInput onSend={handleSendMessage} onStop={handleStopGeneration} disabled={isStreaming} />
            <p className="text-xs text-muted-foreground text-center mt-3">
              Shift + Enter로 줄바꿈, Enter로 전송
            </p>
          </div>
        </div>
      </div>
    </div>
    </ErrorBoundary>
  );
}
