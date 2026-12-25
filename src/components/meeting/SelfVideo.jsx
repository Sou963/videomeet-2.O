"use client";

import { useEffect, useRef } from "react";
import useAudioActivity from "@/hooks/useAudioActivity";
import { MicOffIcon, CrownIcon } from "./icons";

export default function SelfVideo({
  localStream,
  name,
  isHost = false,
  micEnabled = true,
  cameraEnabled = true,
  handRaised = false,
  isScreenSharing = false,
  isFloating = false,
  activeReaction = null,
}) {
  const videoRef = useRef(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.srcObject = localStream || null;
    if (localStream) {
      // Keep playback alive when the element is reused for a new stream,
      // and when the camera is toggled back on (same stream object, so
      // localStream alone would not retrigger this effect).
      video.play().catch(() => {});
    }
  }, [localStream, cameraEnabled]);

  const isSpeaking = useAudioActivity(localStream, micEnabled);
  const initial = name ? name[0].toUpperCase() : "Y";

  return (
    <div
      className={`group relative flex flex-col justify-between overflow-hidden rounded-2xl sm:rounded-3xl border bg-slate-100 dark:bg-[#1A2437] transition-colors duration-200 ${
        isSpeaking
          ? "border-brand-soft ring-1 ring-brand-soft/40"
          : "border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700"
      } ${
        isFloating
          ? "w-48 sm:w-56 aspect-video shadow-2xl z-20 pointer-events-auto"
          : "h-full w-full"
      }`}
    >
      {/* ── Video Stream or Avatar ───────────────────────────────── */}
      {/*
        Always mounted (hidden while the avatar shows): toggling the
        camera back on reuses the same local stream object, and a
        conditionally-mounted element would remount with no srcObject
        attached, leaving a black self-preview.
      */}
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        className={
          cameraEnabled
            ? "h-full w-full object-cover scale-x-[-1]"
            : "hidden"
        }
      />
      {!cameraEnabled && (
        <div className="flex h-full w-full min-h-[160px] flex-col items-center justify-center bg-slate-100 dark:bg-[#1A2437]">
          <div className="flex h-16 w-16 sm:h-20 sm:w-20 items-center justify-center rounded-full bg-slate-200 dark:bg-slate-800 text-2xl sm:text-3xl font-medium text-slate-900 dark:text-[#F8FAFC]">
            {initial}
          </div>
        </div>
      )}

      {/* ── Top Badges ───────────────────────────────────────────── */}
      <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between pointer-events-none">
        <div className="flex items-center gap-1.5">
          {isHost && (
            <span className="flex items-center gap-1 rounded-md bg-amber-100/90 dark:bg-amber-500/15 border border-amber-500/30 px-2 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300 backdrop-blur-md">
              <CrownIcon className="w-3 h-3 text-amber-600 dark:text-amber-400" />
              <span>Host</span>
            </span>
          )}

          {isScreenSharing && (
            <span className="rounded-md bg-emerald-100/90 dark:bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 text-[10px] font-semibold text-emerald-600 dark:text-emerald-300 backdrop-blur-md">
              Presenting
            </span>
          )}
        </div>

        {handRaised && (
          <span className="rounded-md bg-amber-500/90 px-2 py-0.5 text-[10px] font-bold text-slate-950 shadow-md backdrop-blur-md animate-bounce">
            ✋ Hand Raised
          </span>
        )}
      </div>

      {/* ── Reaction overlay ─────────────────────────────────────── */}
      {activeReaction && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center z-20">
          <div className="animate-in zoom-in-50 duration-200 flex h-14 w-14 items-center justify-center rounded-full bg-black/60 text-2xl shadow-xl backdrop-blur-md">
            {activeReaction}
          </div>
        </div>
      )}

      {/* ── Bottom Label: You & Mic status ───────────────────────── */}
      <div className="absolute bottom-2.5 left-2.5 right-2.5 flex items-center justify-between pointer-events-none">
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 rounded-xl bg-white/90 dark:bg-[#080B14]/90 px-2.5 py-1 text-xs font-medium text-slate-900 dark:text-[#F8FAFC] backdrop-blur-md border border-slate-200 dark:border-slate-800">
            <span className="truncate max-w-[120px]">{name || "You"} (You)</span>

            {isSpeaking && (
              <span className="flex items-end gap-0.5 h-3">
                <span className="w-0.5 bg-[#0EA5E9] rounded-full animate-[hudWave_0.7s_ease-in-out_infinite] h-2" />
                <span className="w-0.5 bg-[#0EA5E9] rounded-full animate-[hudWave_0.5s_ease-in-out_infinite] h-3" />
                <span className="w-0.5 bg-[#0EA5E9] rounded-full animate-[hudWave_0.9s_ease-in-out_infinite] h-1.5" />
              </span>
            )}
          </div>

          {!micEnabled && (
            <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-[#EF4444]/90 text-white backdrop-blur-md shadow-xs">
              <MicOffIcon className="w-3.5 h-3.5" />
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
