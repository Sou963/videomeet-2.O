"use client";

import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { SendIcon, ChatIcon } from "./icons";

export default function ChatPanel({ meetingId, name, socketRef, disabled = false }) {
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState("");
  const [sendError, setSendError] = useState("");
  const bottomRef = useRef(null);

  // Load existing messages + attach socket listener. The socket is created
  // asynchronously (after camera/mic acquisition), so ChatPanel may mount
  // before socketRef.current exists; poll briefly until it appears instead
  // of giving up — otherwise this panel would never receive messages.
  useEffect(() => {
    // Merge history with any live messages that arrived while the fetch
    // was in flight (instead of replacing state): a participant's first
    // message sent during this window was previously wiped out when the
    // history response landed. Dedupe by _id covers the opposite race
    // (message present in both history and the live broadcast).
    api(`/meetings/${meetingId}/messages`)
      .then(({ messages: msgs }) => {
        const history = msgs || [];
        setMessages((prev) => {
          if (prev.length === 0) return history;
          const seen = new Set(history.map((m) => m._id).filter(Boolean));
          const merged = [...history];
          for (const live of prev) {
            if (!live._id || !seen.has(live._id)) merged.push(live);
          }
          return merged.sort(
            (a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0)
          );
        });
      })
      .catch(() => {});

    function onChatMessage(msg) {
      setMessages((prev) => {
        if (msg._id && prev.some((m) => m._id === msg._id)) return prev;
        return [...prev, msg];
      });
    }

    let attachedSocket = null;
    let interval = null;

    const attach = () => {
      const socket = socketRef?.current;
      if (!socket || attachedSocket) return;
      socket.on("chat-message", onChatMessage);
      attachedSocket = socket;
      if (interval) {
        clearInterval(interval);
        interval = null;
      }
    };

    attach();
    if (!attachedSocket) {
      interval = setInterval(attach, 300);
    }

    return () => {
      if (interval) clearInterval(interval);
      attachedSocket?.off("chat-message", onChatMessage);
    };
  }, [meetingId, socketRef]);

  // Auto-scroll
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  function send(e) {
    e.preventDefault();
    const trimmed = text.trim();
    const socket = socketRef?.current;
    if (!trimmed || disabled || !socket?.connected) return;
    // Clear the input only once the server confirms delivery; on failure
    // keep the text and show why, instead of silently losing the message.
    socket.emit(
      "chat-message",
      {
        meetingId,
        message: trimmed,
        name,
      },
      (ack) => {
        if (ack?.ok) {
          setText("");
          setSendError("");
        } else {
          setSendError(ack?.error || "Message could not be sent. Please retry.");
        }
      }
    );
  }

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* ── Messages Feed ────────────────────────────────────────── */}
      <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3.5 text-xs">
        {messages.length === 0 && (
          <div className="flex h-full flex-col items-center justify-center text-center text-slate-500 dark:text-slate-400 py-12">
            <ChatIcon className="w-8 h-8 text-slate-400 dark:text-slate-600 mb-2 opacity-60" />
            <p className="font-semibold text-slate-600 dark:text-slate-300">No messages yet</p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 max-w-[200px]">
              Send a note to start collaborating with everyone in the room.
            </p>
          </div>
        )}

        {messages.map((msg, i) => {
          const isMe = msg.senderName === name;
          const initial = msg.senderName ? msg.senderName[0].toUpperCase() : "U";

          return (
            <div
              key={msg._id || i}
              className={`flex flex-col ${isMe ? "items-end" : "items-start"}`}
            >
              <div className="flex items-center gap-2 mb-1">
                <span className="font-semibold text-slate-600 dark:text-slate-300 text-[11px]">
                  {isMe ? "You" : msg.senderName}
                </span>
                {msg.createdAt && (
                  <span className="text-[10px] text-slate-500 dark:text-slate-400">
                    {new Date(msg.createdAt).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                )}
              </div>

              <div
                className={`rounded-2xl px-3.5 py-2.5 max-w-[85%] text-xs leading-relaxed break-words shadow-sm ${
                  isMe
                    ? "bg-[#0EA5E9] text-white"
                    : "bg-slate-100 dark:bg-[#1A2437] text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-800"
                }`}
              >
                {msg.message}
              </div>
            </div>
          );
        })}
        <span ref={bottomRef} />
      </div>

      {/* ── Message Input ────────────────────────────────────────── */}
      {sendError && (
        <p role="alert" className="border-t border-red-500/30 bg-red-50 dark:bg-red-950/40 px-3 py-2 text-[11px] text-red-600 dark:text-red-300">
          {sendError}
        </p>
      )}
      <form
        onSubmit={send}
        className="flex gap-2 border-t border-slate-200 dark:border-slate-800 p-3 bg-slate-50 dark:bg-[#080B14]"
      >
        <input
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            if (sendError) setSendError("");
          }}
          disabled={disabled}
          className="min-w-0 flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D2E] px-3.5 py-2 text-xs text-slate-900 dark:text-[#F8FAFC] placeholder-slate-400 dark:placeholder-slate-500 outline-none transition focus:border-[#0EA5E9]"
          placeholder={disabled ? "Meeting has ended" : "Send a message to everyone…"}
          maxLength={1500}
        />
        <button
          type="submit"
          disabled={disabled || !text.trim()}
          className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#0EA5E9] text-white transition hover:bg-[#0284C7] disabled:opacity-40 shrink-0"
          title="Send"
        >
          <SendIcon className="w-3.5 h-3.5" />
        </button>
      </form>
    </div>
  );
}
