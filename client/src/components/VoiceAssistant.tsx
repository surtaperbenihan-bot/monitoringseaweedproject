import { useState, useRef, useCallback, useEffect } from "react";
import { useLocation } from "wouter";
import { authFetch } from "@/lib/queryClient";

// TypeScript declarations for the Web Speech API
interface SpeechRecognitionEvent extends Event {
  results: SpeechRecognitionResultList;
  resultIndex: number;
}

interface SpeechRecognitionErrorEvent extends Event {
  error: string;
  message: string;
}

interface SpeechRecognition extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((event: SpeechRecognitionEvent) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  onstart: (() => void) | null;
}

declare global {
  interface Window {
    SpeechRecognition: new () => SpeechRecognition;
    webkitSpeechRecognition: new () => SpeechRecognition;
  }
}

type AssistantState = "idle" | "listening" | "processing" | "speaking";

interface AIResponse {
  voice_reply: string;
  action: {
    type: "NAVIGATE" | "ACTION" | "FILTER" | "NONE";
    path?: string;
    target?: string;
    payload?: {
      category?: string;
      search?: string;
      status?: string;
    };
  };
}

export default function VoiceAssistant() {
  const [, setLocation] = useLocation();
  const [state, setState] = useState<AssistantState>("idle");
  const [transcript, setTranscript] = useState("");
  const [reply, setReply] = useState("");
  const [error, setError] = useState("");
  const [showBubble, setShowBubble] = useState(false);
  const recognitionRef = useRef<SpeechRecognition | null>(null);
  const synthRef = useRef(window.speechSynthesis);
  const bubbleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Check browser support
  const isSupported =
    typeof window !== "undefined" &&
    ("SpeechRecognition" in window || "webkitSpeechRecognition" in window);

  // Clear bubble after delay
  const showBubbleTemporary = useCallback((text: string, duration = 5000) => {
    setReply(text);
    setShowBubble(true);
    if (bubbleTimerRef.current) clearTimeout(bubbleTimerRef.current);
    bubbleTimerRef.current = setTimeout(() => setShowBubble(false), duration);
  }, []);

  // Speak text using Web Speech Synthesis API
  const speak = useCallback(
    (text: string): Promise<void> => {
      return new Promise((resolve) => {
        // Cancel any ongoing speech
        synthRef.current.cancel();

        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = "id-ID";
        utterance.rate = 1.05;
        utterance.pitch = 1;

        utterance.onstart = () => setState("speaking");
        utterance.onend = () => {
          setState("idle");
          resolve();
        };
        utterance.onerror = () => {
          setState("idle");
          resolve();
        };

        synthRef.current.speak(utterance);
        showBubbleTemporary(text, 6000);
      });
    },
    [showBubbleTemporary]
  );

  // Send transcript to backend AI
  const sendToAI = useCallback(
    async (text: string) => {
      setState("processing");
      setError("");

      try {
        const res = await authFetch("/api/ai/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ message: text }),
        });

        if (!res.ok) {
          throw new Error(`Server error: ${res.status}`);
        }

        const data: AIResponse = await res.json();

        // Speak the reply
        await speak(data.voice_reply);

        // Perform navigation if requested
        if (data.action.type === "NAVIGATE" && data.action.path) {
          setTimeout(() => {
            setLocation(data.action.path!);
          }, 400); // Small delay so the speech starts before navigation
        }
        
        // Perform in-page action if requested
        if (data.action.type === "ACTION" && data.action.target) {
          // Dispatch a custom event that specific components can listen for
          const event = new CustomEvent("voice-action", {
            detail: data.action.target,
          });
          window.dispatchEvent(event);
        }

        // Perform filter action if requested
        if (data.action.type === "FILTER" && data.action.payload) {
          // If we're not on the dashboard, navigate there first
          if (window.location.pathname !== "/") {
            setLocation("/");
            // Wait for navigation to complete before dispatching filter
            setTimeout(() => {
              window.dispatchEvent(new CustomEvent("voice-filter", { detail: data.action.payload }));
            }, 600);
          } else {
            window.dispatchEvent(new CustomEvent("voice-filter", { detail: data.action.payload }));
          }
        }
      } catch (err: any) {
        const errorMsg = "Maaf, gagal menghubungi asisten AI.";
        setError(errorMsg);
        showBubbleTemporary(errorMsg, 4000);
        setState("idle");
      }
    },
    [speak, setLocation, showBubbleTemporary]
  );

  // Start listening
  const startListening = useCallback(() => {
    if (!isSupported) {
      setError("Browser tidak mendukung Speech Recognition.");
      showBubbleTemporary("Browser tidak mendukung fitur suara.", 4000);
      return;
    }

    // Stop any ongoing speech
    synthRef.current.cancel();
    setError("");
    setTranscript("");
    setReply("");

    const SpeechRecognitionClass =
      window.SpeechRecognition || window.webkitSpeechRecognition;
    const recognition = new SpeechRecognitionClass();

    recognition.lang = "id-ID";
    recognition.continuous = false;
    recognition.interimResults = true;

    recognition.onstart = () => {
      setState("listening");
    };

    recognition.onresult = (event: SpeechRecognitionEvent) => {
      let interimTranscript = "";
      let finalTranscript = "";

      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        if (result.isFinal) {
          finalTranscript += result[0].transcript;
        } else {
          interimTranscript += result[0].transcript;
        }
      }

      setTranscript(finalTranscript || interimTranscript);
    };

    recognition.onerror = (event: SpeechRecognitionErrorEvent) => {
      if (event.error === "no-speech") {
        showBubbleTemporary("Tidak terdeteksi suara. Coba lagi.", 3000);
      } else if (event.error === "not-allowed") {
        showBubbleTemporary("Akses mikrofon ditolak. Izinkan di browser.", 4000);
      }
      setState("idle");
    };

    recognition.onend = () => {
      // When recognition ends, send whatever was captured
      setTranscript((currentTranscript) => {
        if (currentTranscript.trim()) {
          sendToAI(currentTranscript.trim());
        } else {
          setState("idle");
        }
        return currentTranscript;
      });
    };

    recognitionRef.current = recognition;
    recognition.start();
  }, [isSupported, sendToAI, showBubbleTemporary]);

  // Stop listening manually
  const stopListening = useCallback(() => {
    if (recognitionRef.current) {
      recognitionRef.current.stop();
    }
  }, []);

  // Handle FAB click
  const handleClick = useCallback(() => {
    if (state === "listening") {
      stopListening();
    } else if (state === "idle") {
      startListening();
    } else if (state === "speaking") {
      synthRef.current.cancel();
      setState("idle");
    }
    // Do nothing when processing
  }, [state, startListening, stopListening]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (recognitionRef.current) recognitionRef.current.abort();
      synthRef.current.cancel();
      if (bubbleTimerRef.current) clearTimeout(bubbleTimerRef.current);
    };
  }, []);

  // Don't render if browser doesn't support speech APIs
  if (!isSupported && typeof window !== "undefined" && !window.speechSynthesis) {
    return null;
  }

  const getIcon = () => {
    switch (state) {
      case "listening":
        return (
          // Mic active icon
          <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
            <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
            <line x1="12" x2="12" y1="19" y2="22" />
          </svg>
        );
      case "processing":
        return (
          // Loader spinner
          <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="animate-spin">
            <path d="M21 12a9 9 0 1 1-6.219-8.56" />
          </svg>
        );
      case "speaking":
        return (
          // Volume/speaker icon
          <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
            <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
            <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
          </svg>
        );
      default:
        return (
          // Mic off/idle icon
          <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
            <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
            <line x1="12" x2="12" y1="19" y2="22" />
          </svg>
        );
    }
  };

  const getLabel = () => {
    switch (state) {
      case "listening":
        return "Mendengarkan...";
      case "processing":
        return "Memproses...";
      case "speaking":
        return "Berbicara...";
      default:
        return "Asisten Suara";
    }
  };

  return (
    <div className="fixed bottom-6 right-6 z-[9999] flex flex-col items-end gap-3">
      {/* Speech Bubble */}
      {showBubble && reply && (
        <div
          className="max-w-xs rounded-2xl px-4 py-3 text-sm shadow-lg animate-in fade-in slide-in-from-bottom-2 duration-300"
          style={{
            background: "linear-gradient(135deg, #1e293b 0%, #0f172a 100%)",
            color: "#e2e8f0",
            border: "1px solid rgba(56, 189, 248, 0.2)",
          }}
        >
          <p>{reply}</p>
        </div>
      )}

      {/* Transcript Preview (while listening) */}
      {state === "listening" && transcript && (
        <div
          className="max-w-xs rounded-2xl px-4 py-2 text-sm shadow-md animate-in fade-in duration-200"
          style={{
            background: "rgba(15, 23, 42, 0.9)",
            color: "#94a3b8",
            border: "1px solid rgba(100, 116, 139, 0.3)",
          }}
        >
          <p className="italic">"{transcript}"</p>
        </div>
      )}

      {/* FAB Button */}
      <button
        onClick={handleClick}
        disabled={state === "processing"}
        title={getLabel()}
        className={`
          group relative flex h-14 w-14 items-center justify-center rounded-full
          text-white shadow-xl transition-all duration-300 ease-out
          hover:scale-110 active:scale-95
          disabled:opacity-70 disabled:cursor-wait
          focus:outline-none focus:ring-2 focus:ring-sky-400 focus:ring-offset-2 focus:ring-offset-slate-900
          ${state === "listening"
            ? "bg-red-500 hover:bg-red-600"
            : state === "speaking"
              ? "bg-emerald-500 hover:bg-emerald-600"
              : "bg-gradient-to-br from-sky-500 to-blue-600 hover:from-sky-400 hover:to-blue-500"
          }
        `}
        style={{
          boxShadow:
            state === "listening"
              ? "0 0 0 0 rgba(239, 68, 68, 0.7)"
              : state === "speaking"
                ? "0 4px 20px rgba(16, 185, 129, 0.4)"
                : "0 4px 20px rgba(14, 165, 233, 0.4)",
        }}
      >
        {/* Pulsing ring when listening */}
        {state === "listening" && (
          <>
            <span className="absolute inset-0 rounded-full bg-red-400 opacity-75 animate-ping" />
            <span className="absolute inset-0 rounded-full bg-red-400 opacity-40 animate-pulse" />
          </>
        )}

        <span className="relative z-10">{getIcon()}</span>
      </button>
    </div>
  );
}
