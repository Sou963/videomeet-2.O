"use client";

import { useMemo, useRef, useEffect, useState, useCallback } from "react";
import ParticipantGrid from "./ParticipantGrid";
import ParticipantCard from "./ParticipantCard";
import SelfVideo from "./SelfVideo";
import {
  CopyIcon,
  UsersIcon,
  CheckIcon,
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
    <div className="relative flex-1 overflow-hidden bg-slate-50 dark:bg-[#080B14] flex flex-col justify-center items-center">
      {/* ── Waiting State (When alone in meeting) ────────────────── */}
      {totalCount === 1 && (
        <div className="absolute top-4 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2 rounded-full border border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-[#080B14]/90 px-4 py-1.5 text-xs text-slate-600 dark:text-slate-300 shadow-xl backdrop-blur-xl">
          <UsersIcon className="w-3.5 h-3.5 text-[#0284C7] dark:text-[#38BDF8]" />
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
        /* ── Speaker Focus / Screen Share Mode ────────────────────
           Google Meet-style layout: the shared screen (or active speaker)
           takes the large stage, participants stack in a tile column on
           the right on tablets/desktop. On phones the stage goes on top
           (big) with a horizontal participant strip along the bottom. */
        <div className="relative flex flex-col sm:flex-row h-full w-full p-2 sm:p-4 gap-2 sm:gap-3">
          {/* Main Focus Stage (Dominant) */}
          <div className="relative flex-1 min-w-0 min-h-0 overflow-hidden rounded-2xl sm:rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151D2E] shadow-2xl">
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

                {/* Presenter pill (top-right, Google Meet style) */}
                <div className="absolute top-3 right-3 flex items-center gap-2 pointer-events-none">
                  <div className="flex min-w-0 items-center gap-2 rounded-full bg-white/90 dark:bg-[#080B14]/90 py-1.5 pl-1.5 pr-3 text-xs font-medium text-slate-900 dark:text-[#F8FAFC] shadow-lg backdrop-blur-md">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#38BDF8]/25 text-[11px] font-semibold text-[#0284C7] dark:text-[#38BDF8]">
                      {(screenSharer.name || "P").charAt(0).toUpperCase()}
                    </span>
                    <span className="truncate">{screenSharer.name} (Presenting)</span>
                  </div>

                  {screenSharer.isLocal && (
                    <button
                      onClick={onStopScreenShare}
                      className="pointer-events-auto shrink-0 rounded-full bg-red-600 px-3 py-1.5 text-xs font-semibold text-white shadow-md transition hover:bg-red-500"
                    >
                      Stop Sharing
                    </button>
                  )}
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

          {/* Participants: right column on tablets/desktop (presenter
              included while sharing, like Google Meet; tiles stretch to
              fill it), horizontal strip at the bottom on phones so the
              shared screen stays big on top. Names sit at each tile's
              bottom edge in both layouts. */}
          <div className="flex h-28 min-[420px]:h-32 shrink-0 flex-row gap-2 overflow-x-auto pb-1 sm:pb-0 sm:h-auto sm:w-52 lg:w-60 sm:flex-col sm:gap-3 sm:overflow-y-auto sm:overflow-x-hidden">
            {/* Local Video Tile */}
            <div className="aspect-video h-full shrink-0 sm:aspect-auto sm:h-auto sm:min-h-[120px] sm:w-full sm:flex-1">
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

            {/* Remote Participant Tiles */}
            {remoteParticipants
              .filter((p) => !activeFocus || p.peerId !== activeFocus.peerId || screenSharer)
              .map((p) => (
                <div key={p.peerId} className="aspect-video h-full shrink-0 sm:aspect-auto sm:h-auto sm:min-h-[120px] sm:w-full sm:flex-1">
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
