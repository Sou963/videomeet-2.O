"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import useAudioActivity from "@/hooks/useAudioActivity";
import { MicOffIcon, CrownIcon } from "./icons";

export default function ParticipantCard({
  participant,
  isHost = false,
  handRaised = false,
  muteOriginalAudio = false,
  activeReaction = null,
  isScreenSharing = false,
  compact = false,
}) {
  const videoRef = useRef(null);
  const audioRef = useRef(null);
  const [audioBlocked, setAudioBlocked] = useState(false);
  const resumeRemoteAudio = useCallback(() => {
    const playback = audioRef.current?.play();
    if (playback) {
      playback.then(() => setAudioBlocked(false)).catch(() => setAudioBlocked(true));
    }
  }, []);

  // Only show video when the remote stream really carries a video track.
  // An audio-only stream with a stale "video: true" flag used to paint an
  // empty black tile instead of the participant avatar.
  const hasVideoTrack =
    (participant.stream?.getVideoTracks?.().length ?? 0) > 0;
  const hasVideo =
    !!participant.stream &&
    hasVideoTrack &&
    (isScreenSharing || participant.video !== false);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.srcObject = participant.stream || null;
      if (participant.stream) {
        // React can reuse the element when a peer's stream changes, and the
        // autoplay attribute is not re-evaluated for a new srcObject.
        videoRef.current.play().catch(() => {});
      }
    }
    if (audioRef.current) {
      audioRef.current.srcObject = participant.stream || null;
      resumeRemoteAudio();
    }

    document.addEventListener("pointerdown", resumeRemoteAudio);
    document.addEventListener("touchend", resumeRemoteAudio);
    return () => {
      document.removeEventListener("pointerdown", resumeRemoteAudio);
      document.removeEventListener("touchend", resumeRemoteAudio);
    };
  }, [participant.stream, hasVideo, resumeRemoteAudio]);
  const hasAudio = participant.audio !== false;

  // Real audio activity detection using Web Audio API
  const isSpeaking = useAudioActivity(participant.stream, hasAudio);

  const initial = participant.name ? participant.name[0].toUpperCase() : "P";

  return (
    <div
      className={`group relative flex flex-col justify-between overflow-hidden rounded-2xl sm:rounded-3xl border bg-slate-100 dark:bg-[#1A2437] transition-colors duration-200 ${
        isSpeaking
          ? "border-brand-soft ring-1 ring-brand-soft/40"
          : "border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700"
      } ${compact ? "h-full aspect-video" : "h-full w-full"}`}
    >
      {/* ── Video feed or Avatar ─────────────────────────────────── */}
      {/*
        The <video> element is ALWAYS mounted (hidden while the avatar
        shows) so it already carries the remote stream when video becomes
        visible — e.g. a participant turning their camera back on reuses
        the same track/stream object, and a conditionally-mounted element
        would remount with no srcObject attached and stay black.
      */}
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        className={hasVideo ? "h-full w-full object-cover" : "hidden"}
      />
      {!hasVideo && (
        <div className="flex h-full w-full min-h-[160px] flex-col items-center justify-center bg-slate-100 dark:bg-[#1A2437]">
          <div className="flex h-16 w-16 sm:h-20 sm:w-20 items-center justify-center rounded-full bg-slate-200 dark:bg-slate-800 text-2xl sm:text-3xl font-medium text-slate-900 dark:text-[#F8FAFC]">
            {initial}
          </div>
        </div>
      )}

      <audio ref={audioRef} autoPlay playsInline muted={muteOriginalAudio} className="hidden" />

      {audioBlocked && participant.stream && !muteOriginalAudio && (
        <button
          type="button"
          onClick={resumeRemoteAudio}
          className="absolute inset-x-4 bottom-12 z-20 mx-auto w-fit rounded-lg bg-slate-950/90 px-3 py-2 text-xs font-semibold text-white"
        >
          Tap to enable audio
        </button>
      )}

      {/* ── Top Bar: Badges & Screen Sharing ──────────────────────── */}
      <div className="absolute top-3 left-3 right-3 flex items-center justify-between pointer-events-none">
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

        {/* Hand Raised Banner */}
        {handRaised && (
          <span className="flex items-center gap-1 rounded-md bg-amber-500/90 px-2 py-0.5 text-[11px] font-bold text-slate-950 shadow-md backdrop-blur-md animate-bounce">
            ✋ Hand Raised
          </span>
        )}
      </div>

      {/* ── Reaction Animated Overlay ────────────────────────────── */}
      {activeReaction && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center z-20">
          <div className="animate-in zoom-in-50 duration-200 flex h-16 w-16 items-center justify-center rounded-full bg-black/60 text-3xl shadow-xl backdrop-blur-md">
            {activeReaction}
          </div>
        </div>
      )}

      {/* ── Bottom Bar: Name & Mic status ─────────────────────────── */}
      <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between pointer-events-none">
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-2 rounded-xl bg-white/90 dark:bg-[#080B14]/90 px-2.5 py-1 text-xs font-medium text-slate-900 dark:text-[#F8FAFC] backdrop-blur-md border border-slate-200 dark:border-slate-800">
            <span className="truncate max-w-[120px] sm:max-w-[180px]">
              {participant.name || "Participant"}
            </span>

            {/* Speaking audio wave animation */}
            {isSpeaking && (
              <span className="flex items-end gap-0.5 h-3">
                <span className="w-0.5 bg-[#0EA5E9] rounded-full animate-[hudWave_0.7s_ease-in-out_infinite] h-2" />
                <span className="w-0.5 bg-[#0EA5E9] rounded-full animate-[hudWave_0.5s_ease-in-out_infinite] h-3" />
                <span className="w-0.5 bg-[#0EA5E9] rounded-full animate-[hudWave_0.9s_ease-in-out_infinite] h-1.5" />
              </span>
            )}
          </div>

          {!hasAudio && (
            <span
              className="flex h-6 w-6 items-center justify-center rounded-lg bg-[#EF4444]/90 text-white backdrop-blur-md shadow-xs"
              title="Microphone Muted"
            >
              <MicOffIcon className="w-3.5 h-3.5" />
            </span>
          )}
        </div>
      </div>

      {/* ── Connecting indicator if stream not ready ───────────────── */}
      {!participant.stream && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-white/90 dark:bg-[#080B14]/90 backdrop-blur-xs">
          <div className="h-7 w-7 animate-spin rounded-full border-2 border-slate-300 dark:border-slate-700 border-t-[#38BDF8]" />
          <p className="mt-2 text-xs font-medium text-slate-500 dark:text-slate-400">
            {participant.connectionState === "failed"
              ? "Connection failed"
              : participant.connectionState === "reconnecting"
                ? "Reconnecting…"
                : participant.connectionState === "waiting"
                  ? "Waiting for ICE…"
                  : "Connecting video…"}
          </p>
        </div>
      )}
    </div>
  );
}
