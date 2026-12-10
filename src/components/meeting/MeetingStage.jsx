"use client";

import { useMemo, useRef, useEffect, useState, useCallback } from "react";
import ParticipantGrid from "./ParticipantGrid";
import ParticipantCard from "./ParticipantCard";
import SelfVideo from "./SelfVideo";
import {
  ScreenShareIcon,
  CopyIcon,
  UsersIcon,
  CheckIcon,
  MaximizeIcon,
  MinimizeIcon,
} from "./icons";

/**
 * A plain video element that keeps following the given stream.
 * The ref callback alone only ran on mount, so a stream that changed
 * after the first paint (screen share start/stop) was never attached.
 */
function StreamVideo({
  stream,
  className,
  muted = true,
  onNativeFullscreenChange,
}) {
  const videoRef = useRef(null);

  useEffect(() => {
    const element = videoRef.current;
    if (!element) return;
    element.srcObject = stream || null;
    if (stream) {
      element.play().catch(() => {});
    }
    return () => {
      element.srcObject = null;
    };
  }, [stream]);

  useEffect(() => {
    const element = videoRef.current;
    if (!element) return;
    const handleBegin = () => onNativeFullscreenChange(true);
    const handleEnd = () => onNativeFullscreenChange(false);
    element.addEventListener("webkitbeginfullscreen", handleBegin);
    element.addEventListener("webkitendfullscreen", handleEnd);
    return () => {
      element.removeEventListener("webkitbeginfullscreen", handleBegin);
      element.removeEventListener("webkitendfullscreen", handleEnd);
    };
  }, [onNativeFullscreenChange]);

  return (
    <video
      ref={videoRef}
      autoPlay
      playsInline
      muted={muted}
      className={className}
    />
  );
}

export default function MeetingStage({
  viewMode = "gallery",
  localStream,
  screenStream,
  localName,
  isHost,
  micEnabled,
  cameraEnabled,
  handRaised,
  isScreenSharing,
  remoteParticipants,
  raisedHands,
  reactionsMap,
  translationEnabled,
  meetingId,
  onCopyMeetingId,
  onStopScreenShare,
}) {
  const totalCount = 1 + remoteParticipants.length;

  // Detect who is sharing their screen
  const screenSharer = useMemo(() => {
    if (isScreenSharing) {
      return {
        isLocal: true,
        name: localName || "You",
        stream: screenStream || localStream,
      };
    }
    const remoteSharer = remoteParticipants.find((p) => p.screenSharing && p.stream);
    if (remoteSharer) {
      return { isLocal: false, name: remoteSharer.name, participant: remoteSharer };
    }
    return null;
  }, [isScreenSharing, localName, localStream, screenStream, remoteParticipants]);

  // If someone is sharing screen or viewMode is 'speaker' with at least 1 remote participant
  const isSpeakerMode = viewMode === "speaker" || !!screenSharer;

  // ── Fullscreen viewing for the screen share ─────────────────────
  const shareStageRef = useRef(null);
  const [nativeFullscreenShareKey, setNativeFullscreenShareKey] = useState(null);
  // Fallback for browsers (mostly iOS Safari) that block the Fullscreen API
  const [expandedShareKey, setExpandedShareKey] = useState(null);
  const currentShareKey = screenSharer
    ? `${screenSharer.isLocal ? "local" : screenSharer.participant.peerId}:${
        (screenSharer.isLocal
          ? screenSharer.stream
          : screenSharer.participant.stream)?.id || ""
      }`
    : null;
  const expandedView =
    currentShareKey !== null && expandedShareKey === currentShareKey;
  const isNativeFullscreen =
    currentShareKey !== null && nativeFullscreenShareKey === currentShareKey;
  const isFullscreen = isNativeFullscreen || expandedView;
  const handleNativeVideoFullscreenChange = useCallback(
    (active) => setNativeFullscreenShareKey(active ? currentShareKey : null),
    [currentShareKey]
  );

  useEffect(() => {
    const handleFullscreenChange = () => {
      const active =
        (document.fullscreenElement || document.webkitFullscreenElement) ===
        shareStageRef.current;
      setNativeFullscreenShareKey(active ? currentShareKey : null);
    };
    document.addEventListener("fullscreenchange", handleFullscreenChange);
    document.addEventListener("webkitfullscreenchange", handleFullscreenChange);
    return () => {
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
      document.removeEventListener("webkitfullscreenchange", handleFullscreenChange);
    };
  }, [currentShareKey]);

  const exitFullscreenView = useCallback(async () => {
    setExpandedShareKey(null);
    setNativeFullscreenShareKey(null);
    const video = shareStageRef.current?.querySelector("video");
    if (video?.webkitDisplayingFullscreen && video.webkitExitFullscreen) {
      video.webkitExitFullscreen();
      return;
    }
    const fullscreenElement =
      document.fullscreenElement || document.webkitFullscreenElement;
    const exitFullscreen =
      document.exitFullscreen || document.webkitExitFullscreen;
    if (fullscreenElement && exitFullscreen) {
      try {
        await exitFullscreen.call(document);
      } catch {
        /* browser already exited fullscreen */
      }
    }
  }, []);

  const toggleFullscreen = useCallback(async () => {
    if (isFullscreen) {
      await exitFullscreenView();
      return;
    }
    const target = shareStageRef.current;
    if (!target) return;
    const request = target.requestFullscreen || target.webkitRequestFullscreen;
    const video = target.querySelector("video");
    const enterVideoFullscreen = video?.webkitEnterFullscreen;
    if (!request) {
      if (enterVideoFullscreen) {
        enterVideoFullscreen.call(video);
        setNativeFullscreenShareKey(currentShareKey);
      } else {
        setExpandedShareKey(currentShareKey);
      }
      return;
    }
    try {
      await request.call(target);
      setNativeFullscreenShareKey(currentShareKey);
    } catch {
      if (enterVideoFullscreen) {
        try {
          enterVideoFullscreen.call(video);
          setNativeFullscreenShareKey(currentShareKey);
        } catch {
          setExpandedShareKey(currentShareKey);
        }
      } else {
        setExpandedShareKey(currentShareKey);
      }
    }
  }, [currentShareKey, exitFullscreenView, isFullscreen]);

  // Leave fullscreen whenever the share stops or a different person shares.
  // (The fullscreen keys need no clearing here: both are checked against
  // currentShareKey, which is null with no share and includes the stream id
  // for each new share, so a stale key can never reopen the overlay.)
  useEffect(() => {
    if (screenSharer) return;
    const fullscreenElement =
      document.fullscreenElement || document.webkitFullscreenElement;
    const exitFullscreen =
      document.exitFullscreen || document.webkitExitFullscreen;
    if (fullscreenElement && fullscreenElement === shareStageRef.current && exitFullscreen) {
      Promise.resolve(exitFullscreen.call(document)).catch(() => {});
    }
  }, [screenSharer]);

  // "F" toggles fullscreen while a screen share is on screen.
  useEffect(() => {
    if (!screenSharer) return;
    const handleKeyDown = (e) => {
      if (
        e.target.tagName === "INPUT" ||
        e.target.tagName === "TEXTAREA" ||
        e.target.isContentEditable ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey
      ) {
        return;
      }
      if (e.key.toLowerCase() === "f") {
        e.preventDefault();
        void toggleFullscreen();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [screenSharer, toggleFullscreen]);

  // Active speaker or focus participant in speaker view
  const activeFocus = useMemo(() => {
    if (screenSharer) return null; // screen share takes precedence
    // Prefer remote participant who has hand raised or first remote participant
    const raised = remoteParticipants.find((p) => raisedHands[p.peerId]);
    if (raised) return raised;
    return remoteParticipants[0] || null;
  }, [screenSharer, remoteParticipants, raisedHands]);

  return (
    <div className="relative flex-1 overflow-hidden bg-[#080B14] flex flex-col justify-center items-center">
      {/* ── Waiting State (When alone in meeting) ────────────────── */}
      {totalCount === 1 && (
        <div className="absolute top-4 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2 rounded-full border border-slate-800 bg-[#101624]/90 px-4 py-1.5 text-xs text-slate-300 shadow-xl backdrop-blur-xl">
          <UsersIcon className="w-3.5 h-3.5 text-[#38BDF8]" />
          <span>You're the only one here. Share meeting link to invite others.</span>
        </div>
      )}

      {/* ── Gallery View ────────────────────────────────────────── */}
      {!isSpeakerMode ? (
        <ParticipantGrid
          localStream={localStream}
          localName={localName}
          isHost={isHost}
          micEnabled={micEnabled}
          cameraEnabled={cameraEnabled}
          handRaised={handRaised}
          isScreenSharing={isScreenSharing}
          remoteParticipants={remoteParticipants}
          raisedHands={raisedHands}
          reactionsMap={reactionsMap}
          muteOriginalAudio={translationEnabled}
          onCopyMeetingId={onCopyMeetingId}
          meetingId={meetingId}
        />
      ) : (
        /* ── Speaker Focus / Screen Share Mode ──────────────────── */
        <div className="relative flex flex-col h-full w-full p-2 sm:p-4 gap-3">
          {/* Main Focus Stage (Dominant) */}
          <div className="relative flex-1 min-h-0 w-full overflow-hidden rounded-2xl sm:rounded-3xl border border-slate-800/80 bg-[#101624] shadow-2xl">
            {screenSharer ? (
              /* Screen Share View */
              <div
                ref={shareStageRef}
                onDoubleClick={() => void toggleFullscreen()}
                className={`relative h-full w-full bg-black ${
                  isFullscreen
                    ? "fixed inset-0 z-[90] h-screen w-screen rounded-none"
                    : ""
                }`}
              >
                {screenSharer.isLocal ? (
                  <StreamVideo
                    stream={screenSharer.stream}
                    className="h-full w-full object-contain bg-black"
                    onNativeFullscreenChange={handleNativeVideoFullscreenChange}
                  />
                ) : (
                  <StreamVideo
                    stream={screenSharer.participant.stream}
                    className="h-full w-full object-contain bg-black"
                    onNativeFullscreenChange={handleNativeVideoFullscreenChange}
                  />
                )}

                {/* Top Overlay Banner */}
                <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-3 pointer-events-none">
                  <div className="flex min-w-0 items-center gap-2 rounded-xl border border-emerald-500/40 bg-[#080B14]/85 px-3 py-1.5 text-xs font-medium text-emerald-300 shadow-lg backdrop-blur-md">
                    <ScreenShareIcon className="w-4 h-4 shrink-0 text-emerald-400" />
                    <span className="truncate">
                      {screenSharer.name} is sharing their screen
                    </span>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      onClick={() => void toggleFullscreen()}
                      className="pointer-events-auto flex items-center gap-1.5 rounded-xl border border-slate-600/70 bg-[#101624]/90 px-3 py-1.5 text-xs font-semibold text-slate-100 shadow-md backdrop-blur-md transition hover:border-slate-400 hover:bg-[#1A2437]"
                      title={isFullscreen ? "Exit full screen (F)" : "View screen share in full screen (F)"}
                      aria-label={isFullscreen ? "Exit full screen" : "View screen share in full screen"}
                    >
                      {isFullscreen ? (
                        <MinimizeIcon className="w-4 h-4" />
                      ) : (
                        <MaximizeIcon className="w-4 h-4" />
                      )}
                      <span>{isFullscreen ? "Exit full screen" : "Full screen"}</span>
                    </button>

                    {screenSharer.isLocal && (
                      <button
                        onClick={onStopScreenShare}
                        className="pointer-events-auto rounded-xl bg-red-600 px-3 py-1.5 text-xs font-semibold text-white shadow-md transition hover:bg-red-500"
                      >
                        Stop Sharing
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ) : activeFocus ? (
              /* Active Speaker Participant Card */
              <ParticipantCard
                participant={activeFocus}
                isHost={activeFocus.role === "host"}
                handRaised={raisedHands[activeFocus.peerId]}
                muteOriginalAudio={translationEnabled}
                activeReaction={reactionsMap[activeFocus.peerId]}
                isScreenSharing={false}
              />
            ) : (
              /* Self Focus if alone in speaker mode */
              <SelfVideo
                localStream={localStream}
                name={localName}
                isHost={isHost}
                micEnabled={micEnabled}
                cameraEnabled={cameraEnabled}
                handRaised={handRaised}
                isScreenSharing={isScreenSharing}
                activeReaction={reactionsMap["local"]}
              />
            )}
          </div>

          {/* Smaller Participant Strip at bottom */}
          <div className="flex items-center gap-3 h-28 sm:h-36 shrink-0 overflow-x-auto pb-1 px-1">
            {/* Local Video Thumbnail */}
            <div className="h-full aspect-video shrink-0">
              <SelfVideo
                localStream={localStream}
                name={localName}
                isHost={isHost}
                micEnabled={micEnabled}
                cameraEnabled={cameraEnabled}
                handRaised={handRaised}
                isScreenSharing={isScreenSharing}
                activeReaction={reactionsMap["local"]}
              />
            </div>

            {/* Remote Participant Thumbnails */}
            {remoteParticipants
              .filter((p) => !activeFocus || p.peerId !== activeFocus.peerId || screenSharer)
              .map((p) => (
                <div key={p.peerId} className="h-full aspect-video shrink-0">
                  <ParticipantCard
                    participant={p}
                    isHost={p.role === "host"}
                    handRaised={raisedHands[p.peerId]}
                    muteOriginalAudio={translationEnabled}
                    activeReaction={reactionsMap[p.peerId]}
                    isScreenSharing={p.screenSharing}
                    compact={true}
                  />
                </div>
              ))}
          </div>
        </div>
      )}
    </div>
  );
}
