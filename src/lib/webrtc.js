/**
 * webrtc.js — Reusable WebRTC helpers for VideoMeet.
 *
 * This module provides:
 *  - ICE server fetching from the backend
 *  - Peer connection factory with ICE candidate queuing
 *  - Deterministic negotiation (lower socket ID creates the offer)
 *  - Track management helpers
 */

import { api } from "./api";

/**
 * Fetch ICE server config from the backend.
 * TURN credentials are fetched per call so short-lived credentials can rotate.
 */
// TURN credentials are served ONLY by the backend endpoint below.
// They must never come from NEXT_PUBLIC_* frontend env vars: anything in a
// NEXT_PUBLIC_ var is baked into the public client bundle, i.e. the TURN
// password would be world-readable (this previously happened in production).
// If the backend is unreachable we fall back to STUN-only and report
// turnConfigured=null ("unknown"), never a false "not configured" alarm.

// Drop any ICE server entry a browser would reject constructor-wide: a
// turn:/turns: URL without username+credential throws in
// `new RTCPeerConnection()`, taking down ALL peer connections (participants
// stuck on "Waiting for ICE…"). STUN-only entries are always safe.
function isUsableIceServer(server) {
  if (!server || typeof server !== "object") return false;
  const urls = Array.isArray(server.urls) ? server.urls : [server.urls];
  const needsCredential = urls.some(
    (url) => typeof url === "string" && /^turns?:/i.test(url)
  );
  if (!needsCredential) return urls.length > 0 && urls.every((url) => typeof url === "string" && url.length > 0);
  // Accept either spelling from the backend, but only keep the entry if it
  // carries both halves of the credential.
  return Boolean(server.username) && Boolean(server.credential || server.password);
}

function sanitizeIceServers(servers) {
  const usable = (servers || []).filter(isUsableIceServer);
  // Normalize a backend that spelled it `password` so the browser accepts it.
  return usable.map((server) =>
    server.credential || !server.password
      ? server
      : { ...server, credential: server.password }
  );
}

function fallbackIceServers() {
  // Multiple independent STUN providers: a single dead/blocked STUN host
  // must not leave a peer with no server-reflexive candidates at all.
  // (STUN alone still cannot relay across symmetric NATs/mobile CGNAT —
  // that is what the TURN entries below are for.)
  return [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
    { urls: "stun:stun.cloudflare.com:3478" },
    { urls: "stun:global.turn.twilio.com:3478" },
  ];
}

function isTurnServer(server) {
  const urls = Array.isArray(server?.urls) ? server.urls : [server?.urls];
  return urls.some((url) => typeof url === "string" && /^turns?:/i.test(url));
}

// Dedupe identical entries, then put TURN first: on restrictive networks
// (mobile carrier NAT, corporate firewalls) only a relay candidate can
// connect, and gathering one over TCP/TLS can take a few seconds, so it
// should not start after every STUN entry. STUN entries follow; browsers
// still try direct (host/srflx) pairs first when both sides can.
function orderIceServers(servers) {
  const seen = new Set();
  const unique = [];
  for (const server of servers || []) {
    const urls = Array.isArray(server.urls) ? server.urls.join(",") : server.urls;
    const key = `${urls}|${server.username || ""}|${server.credential || ""}`;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(server);
  }
  return [
    ...unique.filter(isTurnServer),
    ...unique.filter((server) => !isTurnServer(server)),
  ];
}

// Retry instead of giving up after one short timeout. On a free-tier
// backend (e.g. Render) the service may be asleep when the page loads:
// the first request wakes it but takes far longer than 5-8s to answer.
// Falling back to STUN-only there permanently breaks cross-network calls
// for that session even though the backend TURN was fine a few seconds
// later. Peers wait on this promise, so retrying delays media by seconds
// on a cold start instead of failing the call on another PC/mobile.
// Only network/timeout failures are retried — an HTTP error response
// means the backend answered, so retrying cannot help there.
const ICE_CONFIG_ATTEMPTS = 3;
const ICE_CONFIG_TIMEOUT_MS = 15000;

export async function getIceServers(meetingId) {
  let lastError = null;
  for (let attempt = 1; attempt <= ICE_CONFIG_ATTEMPTS; attempt += 1) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), ICE_CONFIG_TIMEOUT_MS);
    try {
      const data = await api(
        `/webrtc/ice-servers?meetingId=${encodeURIComponent(meetingId)}`,
        { signal: controller.signal }
      );
      if (!Array.isArray(data.iceServers) || data.iceServers.length === 0) {
        throw new Error("Backend returned no ICE servers");
      }
      const iceServers = orderIceServers(sanitizeIceServers(data.iceServers));
      return {
        iceServers: iceServers.length ? iceServers : fallbackIceServers(),
        // true/false strictly mirror the backend: false here means TURN
        // really is unconfigured server-side (credentials/URLs missing).
        turnConfigured: Boolean(data.turnConfigured),
      };
    } catch (error) {
      lastError = error;
      const backendAnswered = typeof error?.status === "number";
      if (backendAnswered || attempt === ICE_CONFIG_ATTEMPTS) break;
      console.warn(
        `[WebRTC] ICE configuration attempt ${attempt} failed (${error.message}); retrying…`
      );
      await new Promise((resolve) => setTimeout(resolve, 2000));
    } finally {
      clearTimeout(timeout);
    }
  }

  // Backend unreachable/slow: we do NOT know whether TURN is configured.
  // Report null ("unknown") so the UI doesn't falsely claim it is missing;
  // STUN still lets same-network peers connect meanwhile.
  console.error(
    "[WebRTC] Could not load backend ICE configuration (TURN status unknown):",
    lastError?.message
  );
  return {
    iceServers: orderIceServers(sanitizeIceServers(fallbackIceServers())),
    turnConfigured: null,
  };
}

// ── Peer wrapper ─────────────────────────────────────────────────────

/**
 * Creates and returns a wrapped RTCPeerConnection with built-in
 * ICE candidate queuing and deterministic negotiation.
 *
 * @param {Object} opts
 * @param {RTCIceServer[]} opts.iceServers
 * @param {MediaStream|null} opts.localStream — local media to add
 * @param {string} opts.myId — our socket ID
 * @param {string} opts.peerId — remote socket ID
 * @param {string} opts.peerName — display name of remote peer
 * @param {string} opts.meetingId
 * @param {import("socket.io-client").Socket} opts.socket
 * @param {(peerId: string, stream: MediaStream) => void} opts.onRemoteStream
 * @param {(peerId: string, state: string) => void} opts.onConnectionStatus
 * @returns {{ pc: RTCPeerConnection, close: () => void, handleSignal: (signal: any) => Promise<void> }}
 */
export function createPeer({
  iceServers,
  localStream,
  myId,
  peerId,
  peerName,
  meetingId,
  socket,
  onRemoteStream,
  onConnectionStatus,
  onDataChannel,
  onTurnError,
}) {
  const pc = new RTCPeerConnection({ iceServers, iceCandidatePoolSize: 4 });

  function attachFileChannel(channel) {
    channel.binaryType = "arraybuffer";
    channel.bufferedAmountLowThreshold = 256 * 1024;
    onDataChannel?.(channel, peerId);
  }

  pc.ondatachannel = ({ channel }) => {
    if (channel.label === "file-transfer") attachFileChannel(channel);
    else channel.close();
  };

  if (myId < peerId) {
    attachFileChannel(pc.createDataChannel("file-transfer", { ordered: true }));
  }

  // Queue ICE candidates that arrive before remote description is set
  let remoteDescriptionSet = false;
  const candidateQueue = [];
  let incomingSignals = Promise.resolve();
  let remoteStream = new MediaStream();
  let disconnectTimer = null;
  let statsTimer = null;
  let restartInProgress = false;
  let restartAttempts = 0;
  let lastRestartRequestAt = 0;
  let negotiationPending = false;
  let offerInProgress = false;
  // Set when THIS side attached a brand-new track (camera/mic turned on
  // after the peer connection was negotiated) and must therefore create
  // the next offer itself, regardless of socket-ID order. Chrome does not
  // signal an answerer's late sender track when the offerer re-offers:
  // the answer stays "recvonly" with no SSRC and zero media flows (verified
  // in loopback tests), while an offer from the track-owning side works.
  let selfOfferPending = false;
  // Higher-ID peer retries until the lower-ID peer's offer arrives. A single
  // retry is not enough: if it fires while either side is still mid-negotiation
  // (have-local-offer), the request is dropped and the new track never sends.
  let negotiationRetryTimer = null;
  let negotiationWaitStartedAt = 0;
  let lastNegotiationRequestAt = 0;
  let lastRestartFallbackAt = 0;

  // Any local change (track added, direction upgraded) funnels through the
  // same deterministic renegotiation path instead of relying only on the
  // manual call sites in addLocalTrack.
  pc.onnegotiationneeded = () => requestNegotiation();

  const localTracks = localStream?.getTracks() || [];
  for (const kind of ["audio", "video"]) {
    const track = localTracks.find((candidate) => candidate.kind === kind);
    if (track) {
      pc.addTrack(track, localStream);
    } else {
      // Pre-create a sendrecv transceiver even when we have no track yet.
      // The m-line is then negotiated from the very first offer/answer, so
      // when the camera/mic arrives later (toggle on, late permission) it
      // can be attached with sender.replaceTrack() and starts flowing with
      // NO renegotiation. A "recvonly" m-line instead forces a direction
      // upgrade plus a fresh offer/answer round-trip, which browsers reject
      // or drop in enough join orders to leave remote tiles black.
      pc.addTransceiver(kind, { direction: "sendrecv" });
    }
  }
  // ── Handle incoming remote track ─────────────────────────────────
  pc.ontrack = ({ track }) => {
    const previousTrack = remoteStream
      .getTracks()
      .find((remoteTrack) => remoteTrack.kind === track.kind);
    if (previousTrack && previousTrack.id !== track.id) {
      remoteStream.removeTrack(previousTrack);
    }
    if (!remoteStream.getTracks().some((remoteTrack) => remoteTrack.id === track.id)) {
      remoteStream.addTrack(track);
    }
    onRemoteStream(peerId, new MediaStream(remoteStream.getTracks()));
    console.info("[WebRTC] Remote media track received", {
      peerId,
      kind: track.kind,
      audioTracks: remoteStream.getAudioTracks().length,
      videoTracks: remoteStream.getVideoTracks().length,
    });
    track.addEventListener("ended", () => {
      remoteStream.removeTrack(track);
      onRemoteStream(peerId, new MediaStream(remoteStream.getTracks()));
    }, { once: true });
  };

  // ── Send ICE candidates to remote peer ───────────────────────────
  pc.onicecandidate = (event) => {
    if (!event.candidate) return;
    console.debug("[WebRTC] Sending trickled ICE candidate", { peerId });
    socket.emit("webrtc-signal", {
      meetingId,
      targetId: peerId,
      signal: { type: "candidate", candidate: event.candidate.toJSON() },
    });
  };

  async function logStats() {
    try {
      const stats = await pc.getStats();
      const reports = [...stats.values()];
      const inbound = reports.filter((report) => report.type === "inbound-rtp");
      const outbound = reports.filter((report) => report.type === "outbound-rtp");
      const selectedPair = reports.find(
        (report) =>
          report.type === "candidate-pair" &&
          (report.selected || (report.nominated && report.state === "succeeded"))
      );
      const localCandidate = selectedPair && stats.get(selectedPair.localCandidateId);
      const remoteCandidate = selectedPair && stats.get(selectedPair.remoteCandidateId);

      console.info("[WebRTC] Peer media stats", {
        peerId,
        connectionState: pc.connectionState,
        iceConnectionState: pc.iceConnectionState,
        candidatePair: selectedPair?.state || "unselected",
        localCandidateType: localCandidate?.candidateType || "unknown",
        remoteCandidateType: remoteCandidate?.candidateType || "unknown",
        audioBytesReceived: inbound
          .filter((report) => report.kind === "audio" || report.mediaType === "audio")
          .reduce((total, report) => total + (report.bytesReceived || 0), 0),
        videoBytesReceived: inbound
          .filter((report) => report.kind === "video" || report.mediaType === "video")
          .reduce((total, report) => total + (report.bytesReceived || 0), 0),
        audioBytesSent: outbound
          .filter((report) => report.kind === "audio" || report.mediaType === "audio")
          .reduce((total, report) => total + (report.bytesSent || 0), 0),
        videoBytesSent: outbound
          .filter((report) => report.kind === "video" || report.mediaType === "video")
          .reduce((total, report) => total + (report.bytesSent || 0), 0),
      });
    } catch (error) {
      console.warn("[WebRTC] Could not read peer stats:", error.message);
    }
  }

  function reportConnectionStatus() {
    const iceState = pc.iceConnectionState;
    const state =
      iceState === "connected" || iceState === "completed"
        ? "connected"
        : iceState === "failed"
          ? "failed"
          : iceState === "disconnected"
            ? "reconnecting"
            : iceState === "checking"
              ? "waiting"
              : "connecting";

    onConnectionStatus(peerId, state);
    console.info("[WebRTC] Peer connection status", {
      peerId,
      signalingState: pc.signalingState,
      gatheringState: pc.iceGatheringState,
      iceConnectionState: iceState,
      connectionState: pc.connectionState,
    });
  }

  async function restartIce() {
    if (
      myId > peerId ||
      restartInProgress ||
      restartAttempts >= 3 ||
      pc.signalingState !== "stable" ||
      !socket.connected
    ) {
      return false;
    }

    restartInProgress = true;
    restartAttempts += 1;
    try {
      // Refresh ICE servers before restarting: backend-issued TURN
      // credentials are short-lived (coturn REST / provider ephemeral
      // creds, ~1h). Restarting with the stale credentials captured when
      // this peer was created can never gather a relay candidate again,
      // so a long call — or a mobile peer returning from the background —
      // stays on "Waiting for ICE…" even though a fresh config works.
      try {
        const freshConfiguration = await getIceServers(meetingId);
        pc.setConfiguration({ iceServers: freshConfiguration.iceServers });
      } catch (refreshError) {
        console.warn(
          "[WebRTC] Could not refresh ICE servers before restart:",
          refreshError.message
        );
      }
      const offer = await pc.createOffer({ iceRestart: true });
      await pc.setLocalDescription(offer);
      socket.emit("webrtc-signal", {
        meetingId,
        targetId: peerId,
        signal: pc.localDescription,
      });
      return true;
    } catch (err) {
      console.warn("[WebRTC] ICE restart failed:", err.message);
      return false;
    } finally {
      restartInProgress = false;
    }
  }

  function requestIceRestart() {
    if (myId < peerId) {
      restartIce();
      return;
    }

    const now = Date.now();
    if (now - lastRestartRequestAt < 10000 || !socket.connected) return;
    lastRestartRequestAt = now;
    socket.emit("webrtc-signal", {
      meetingId,
      targetId: peerId,
      signal: { type: "ice-restart-request" },
    });
  }

  // ── Monitor connection state ─────────────────────────────────────
  pc.oniceconnectionstatechange = () => {
    reportConnectionStatus();
    if (pc.iceConnectionState === "connected" || pc.iceConnectionState === "completed") {
      clearTimeout(disconnectTimer);
      disconnectTimer = null;
      restartAttempts = 0;
      if (!statsTimer) {
        logStats();
        statsTimer = setInterval(logStats, 15000);
      }
    } else if (pc.iceConnectionState === "failed") {
      clearTimeout(disconnectTimer);
      disconnectTimer = null;
      clearInterval(statsTimer);
      statsTimer = null;
      requestIceRestart();
    } else if (pc.iceConnectionState === "disconnected" && !disconnectTimer) {
      clearInterval(statsTimer);
      statsTimer = null;
      disconnectTimer = setTimeout(() => {
        disconnectTimer = null;
        if (pc.iceConnectionState === "disconnected") requestIceRestart();
      }, 10000);
    }
  };

  pc.onicegatheringstatechange = () => {
    console.info("[WebRTC] ICE gathering state", {
      peerId,
      state: pc.iceGatheringState,
    });
  };

  pc.onicecandidateerror = (event) => {
    console.warn("[WebRTC] ICE candidate gathering error", {
      peerId,
      url: event.url,
      errorCode: event.errorCode,
      errorText: event.errorText,
    });
    // A 401/403 from a TURN server means the relay rejected our allocation
    // (invalid/expired credentials) — a connectivity failure, distinct from
    // TURN being unconfigured. Surface it so the UI can say so accurately.
    if (
      typeof event.url === "string" &&
      /^turns?:/i.test(event.url) &&
      (event.errorCode === 401 || event.errorCode === 403)
    ) {
      onTurnError?.(peerId, { url: event.url, errorCode: event.errorCode });
    }
  };

  pc.onsignalingstatechange = () => {
    console.info("[WebRTC] Signaling state", {
      peerId,
      state: pc.signalingState,
    });
    if (pc.signalingState === "stable") {
      void flushNegotiation();
      void flushSelfOffer();
    }
  };

  pc.onconnectionstatechange = () => {
    console.info("[WebRTC] Peer connection state", {
      peerId,
      state: pc.connectionState,
    });
    if (pc.connectionState === "closed") {
      onConnectionStatus(peerId, "failed");
    }
  };

  async function createOffer(iceRestart = false) {
    if (pc.signalingState !== "stable" || offerInProgress) return false;
    offerInProgress = true;
    try {
      const offer = await pc.createOffer({ iceRestart });
      await pc.setLocalDescription(offer);
      socket.emit("webrtc-signal", {
        meetingId,
        targetId: peerId,
        signal: pc.localDescription,
      });
      return true;
    } catch (err) {
      console.warn("[WebRTC] Offer creation error:", err.message);
      return false;
    } finally {
      offerInProgress = false;
    }
  }

  async function flushNegotiation() {
    if (
      myId > peerId ||
      !negotiationPending ||
      pc.signalingState !== "stable" ||
      offerInProgress
    ) {
      return;
    }
    negotiationPending = false;
    const offerCreated = await createOffer();
    if (!offerCreated && pc.signalingState !== "stable") {
      negotiationPending = true;
    }
  }

  // Offer created by the side that just attached a new track, whichever
  // socket ID is lower. Used for late camera/mic attaches (see
  // selfOfferPending above); the normal initial negotiation still uses
  // the deterministic lower-ID offerer via flushNegotiation.
  async function flushSelfOffer() {
    if (!selfOfferPending || pc.signalingState !== "stable" || offerInProgress) {
      return;
    }
    selfOfferPending = false;
    const offerCreated = await createOffer();
    if (!offerCreated && pc.signalingState !== "stable") {
      selfOfferPending = true;
    }
  }

  function requestSelfOffer() {
    selfOfferPending = true;
    void flushSelfOffer();
  }

  function clearNegotiationFallback() {
    if (negotiationRetryTimer) {
      clearInterval(negotiationRetryTimer);
      negotiationRetryTimer = null;
    }
    negotiationWaitStartedAt = 0;
  }

  // The lower-ID peer owns offer creation. If no offer arrives (older backend
  // drops "negotiation-needed", or the peer was mid-negotiation when the
  // request landed), keep asking for a renegotiation via "ice-restart-request"
  // until an offer/answer comes back — otherwise a camera track added after
  // the connection was created is never sent and remote tiles stay black.
  function scheduleNegotiationRetry() {
    if (negotiationRetryTimer) return;
    negotiationWaitStartedAt = Date.now();
    negotiationRetryTimer = setInterval(() => {
      if (!socket.connected || pc.signalingState !== "stable") return;
      const now = Date.now();
      if (now - negotiationWaitStartedAt > 30000) {
        clearNegotiationFallback();
        return;
      }
      if (now - lastRestartFallbackAt < 2500) return;
      lastRestartFallbackAt = now;
      socket.emit("webrtc-signal", {
        meetingId,
        targetId: peerId,
        signal: { type: "ice-restart-request" },
      });
    }, 1000);
    negotiationRetryTimer?.unref?.();
  }

  function requestNegotiation() {
    if (myId < peerId) {
      negotiationPending = true;
      void flushNegotiation();
      return;
    }
    if (!socket.connected) return;
    // We attached a new track ourselves and are about to offer; asking the
    // peer to re-offer instead would not signal our sender track (and the
    // resulting simultaneous offers are handled by glare rollback below).
    if (selfOfferPending) return;

    const now = Date.now();
    if (now - lastNegotiationRequestAt >= 2000) {
      lastNegotiationRequestAt = now;
      socket.emit("webrtc-signal", {
        meetingId,
        targetId: peerId,
        signal: { type: "negotiation-needed" },
      });
    }
    scheduleNegotiationRetry();
  }

  // ── Signal handler ───────────────────────────────────────────────
  async function processSignal(signal) {
    try {
      if (signal.type === "ice-restart-request") {
        // Never drop this silently: if we cannot restart right now (signaling
        // not stable yet, restart in flight, attempts exhausted), queue a
        // normal renegotiation so it flushes as soon as we reach "stable".
        // A plain offer carries the same new/changed tracks.
        const restarted = await restartIce();
        if (!restarted && myId < peerId) {
          negotiationPending = true;
          void flushNegotiation();
        }
      } else if (signal.type === "negotiation-needed") {
        if (myId < peerId) {
          negotiationPending = true;
          await flushNegotiation();
        }
      } else if (signal.type === "offer") {
        clearNegotiationFallback();
        if (pc.signalingState === "have-local-offer") {
          // Glare: both sides offered at once (e.g. both toggled a track
          // on). The higher socket ID is polite: roll back our offer,
          // accept theirs, and re-offer our track change once stable.
          // The lower ID is impolite: keep our offer, drop theirs; the
          // polite side answers ours and re-offers its change afterwards.
          if (myId < peerId) {
            return;
          }
          try {
            await pc.setLocalDescription({ type: "rollback" });
          } catch (rollbackError) {
            console.warn("[WebRTC] Rollback failed:", rollbackError.message);
            return;
          }
          selfOfferPending = true;
        }
        remoteDescriptionSet = false;
        await pc.setRemoteDescription(new RTCSessionDescription(signal));
        remoteDescriptionSet = true;
        // Flush queued candidates
        for (const c of candidateQueue) {
          try {
            await pc.addIceCandidate(new RTCIceCandidate(c));
          } catch (error) {
            console.warn("[WebRTC] Could not add queued ICE candidate:", error.message);
          }
        }
        candidateQueue.length = 0;

        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        socket.emit("webrtc-signal", {
          meetingId,
          targetId: peerId,
          // Emit the applied local description (same shape as offers), not
          // the raw createAnswer() result, so the SDP that was actually
          // negotiated is what crosses the signaling socket.
          signal: pc.localDescription,
        });
      } else if (signal.type === "answer") {
        clearNegotiationFallback();
        remoteDescriptionSet = false;
        await pc.setRemoteDescription(new RTCSessionDescription(signal));
        remoteDescriptionSet = true;
        for (const c of candidateQueue) {
          try {
            await pc.addIceCandidate(new RTCIceCandidate(c));
          } catch (error) {
            console.warn("[WebRTC] Could not add queued ICE candidate:", error.message);
          }
        }
        candidateQueue.length = 0;
      } else if (signal.type === "candidate" && signal.candidate) {
        if (remoteDescriptionSet) {
          await pc.addIceCandidate(new RTCIceCandidate(signal.candidate));
        } else {
          candidateQueue.push(signal.candidate);
        }
      }
    } catch (err) {
      console.warn("[WebRTC] Signal handling error:", err.message);
    }
  }

  function handleSignal(signal) {
    incomingSignals = incomingSignals.then(() => processSignal(signal));
    return incomingSignals;
  }

  // ── Deterministic negotiation: lower socket ID creates offer ─────
  async function maybeCreateOffer() {
    if (myId < peerId) {
      await createOffer();
    }
    // If myId > peerId, we wait for the other peer to send us an offer.
  }

  function close() {
    clearTimeout(disconnectTimer);
    clearInterval(statsTimer);
    clearNegotiationFallback();
    try {
      pc.close();
    } catch {
      /* already closed */
    }
  }

  async function addLocalTrack(track) {
    const transceiver = pc
      .getTransceivers()
      .find((candidate) => candidate.receiver.track.kind === track.kind);

    // Already sending on this m-line (e.g. screen share replacing the camera
    // track): swap the track in place, no renegotiation needed.
    if (transceiver?.sender.track) {
      await transceiver.sender.replaceTrack(track);
      return;
    }

    if (!transceiver) {
      pc.addTrack(track);
      requestSelfOffer();
      return;
    }

    // Transceiver exists but has no sender track yet (camera/mic turned on
    // after this peer was negotiated). Attach the track, then let THIS
    // side create the offer: when the offerer re-offers instead, Chrome
    // keeps the answerer's answer at "recvonly" with no SSRC for this
    // m-line and no media ever flows — the host sees a black tile even
    // though ICE is connected. An offer from the attaching side signals
    // the sender correctly in both roles (verified in loopback tests).
    // (Setting direction before replaceTrack also covers any legacy
    // recvonly transceiver.) If replaceTrack is still rejected, fall back
    // to addTrack() with a fresh transceiver, still self-offered.
    // Mark the self-offer pending BEFORE the async attach so the automatic
    // onnegotiationneeded handler does not fire competing signals meanwhile.
    selfOfferPending = true;
    try {
      if (transceiver.direction !== "sendrecv") {
        transceiver.direction = "sendrecv";
      }
      await transceiver.sender.replaceTrack(track);
    } catch (error) {
      console.warn(
        "[WebRTC] Could not reuse transceiver, adding a new track:",
        error.message
      );
      pc.addTrack(track);
    }
    void flushSelfOffer();
  }

  return { pc, close, handleSignal, maybeCreateOffer, addLocalTrack };
}

/**
 * Replace the video track on all senders in the given peer connections map.
 * Used for screen-share → camera restore flow.
 */
export function replaceVideoTrack(peersMap, newTrack) {
  for (const entry of Object.values(peersMap)) {
    const transceiver = entry.pc
      .getTransceivers()
      .find((item) => item.receiver.track.kind === "video");
    const sender = transceiver?.sender ||
      entry.pc.getSenders().find((item) => item.track?.kind === "video");
    if (sender) sender.replaceTrack(newTrack).catch(() => {});
    if (transceiver && newTrack) transceiver.direction = "sendrecv";
  }
}
