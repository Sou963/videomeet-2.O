import { io } from "socket.io-client";

const configuredSocketUrl =
  process.env.NEXT_PUBLIC_SOCKET_URL || "http://localhost:5000";
const SOCKET_URL = (
  /^https?:\/\//i.test(configuredSocketUrl)
    ? configuredSocketUrl
    : `${configuredSocketUrl.startsWith("localhost") ? "http" : "https"}://${configuredSocketUrl}`
).replace(/\/+$/, "");

let activeSocket = null;
let activeMeetingToken = null;

/**
 * Returns a shared Socket.IO instance. If one already exists and is
 * connected, it is reused. Otherwise a fresh connection is created.
 *
 * This avoids the bug where ChatPanel and MeetingRoom each created
 * their own socket causing duplicate join events and signaling races.
 */
export function getSocket(meetingToken) {
  if (activeSocket && activeMeetingToken === meetingToken) return activeSocket;
  if (activeSocket) {
    activeSocket.removeAllListeners();
    activeSocket.disconnect();
  }
  activeMeetingToken = meetingToken;
  activeSocket = io(SOCKET_URL, {
    auth: { meetingToken },
    withCredentials: false,
    autoConnect: true,
    // Polling first (works everywhere, incl. through proxies that block
    // WebSocket), then upgrade to WebSocket when available.
    transports: ["polling", "websocket"],
    reconnection: true,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 10000,
    // Enough attempts to ride out a backend cold start / deploy restart
    // (with the capped backoff above this stays slow and polite), instead
    // of giving up after ~30s. The singleton above prevents duplicates:
    // repeated getSocket calls with the same token reuse this instance.
    reconnectionAttempts: 30,
    // Render free-tier cold starts can hold the handshake for ~a minute.
    timeout: 45000,
  });
  return activeSocket;
}

/**
 * Disconnect and destroy the shared socket.
 */
export function destroySocket() {
  if (activeSocket) {
    activeSocket.removeAllListeners();
    activeSocket.disconnect();
    activeSocket = null;
    activeMeetingToken = null;
  }
}

/**
 * Legacy alias kept for backward compat — same as getSocket.
 */
export const createSocket = getSocket;
