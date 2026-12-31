const API = "/api";
const memoryMeetingTokens = new Map();

const meetingTokenKey = (meetingId) => `videomeet:meeting-access:${meetingId}`;

export function getMeetingAccessToken(meetingId) {
  try {
    return sessionStorage.getItem(meetingTokenKey(meetingId)) ||
      memoryMeetingTokens.get(meetingId) ||
      null;
  } catch {
    return memoryMeetingTokens.get(meetingId) || null;
  }
}

export function saveMeetingAccessToken(meetingId, token) {
  memoryMeetingTokens.set(meetingId, token);
  try {
    sessionStorage.setItem(meetingTokenKey(meetingId), token);
  } catch {
    return false;
  }
  return true;
}

export function clearMeetingAccessToken(meetingId) {
  memoryMeetingTokens.delete(meetingId);
  try {
    sessionStorage.removeItem(meetingTokenKey(meetingId));
  } catch {
    // The session is already unavailable if browser storage is disabled.
  }
  return true;
}

function meetingIdFromRequest(path, options) {
  const pathMeetingId = path.match(
    /^\/meetings\/([^/?]+)\/(?:messages|session|status)(?:[/?]|$)/
  )?.[1];
  if (pathMeetingId) return decodeURIComponent(pathMeetingId);

  const query = path.match(/[?&]meetingId=([^&]+)/)?.[1];
  if (query) return decodeURIComponent(query);

  if (typeof options.body === "string") {
    try {
      return JSON.parse(options.body).meetingId;
    } catch {
      return null;
    }
  }
  return null;
}

// Render's free tier spins the backend down when idle; the first request
// after that can take ~30-60s while the instance wakes. GET requests are
// therefore retried with backoff on network failures (never on HTTP error
// responses, and never for non-GET requests, which must not be duplicated).
const GET_RETRY_DELAYS_MS = [2000, 4000, 8000];
const GET_ATTEMPT_TIMEOUT_MS = 30000;
const WRITE_ATTEMPT_TIMEOUT_MS = 60000;

function isOffline() {
  return typeof navigator !== "undefined" && navigator.onLine === false;
}

function unreachableError() {
  if (isOffline()) {
    return new Error(
      "You appear to be offline. Check your internet connection and try again."
    );
  }
  return new Error(
    "Cannot reach the VideoMeet server. It may be waking up (free-tier servers sleep when idle and take about a minute to start) or currently unavailable. Please wait a moment and try again."
  );
}

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function api(path, options = {}) {
  const url = `${API}${path}`;
  const meetingId = meetingIdFromRequest(path, options);
  const meetingToken = meetingId ? getMeetingAccessToken(meetingId) : null;
  const headers = {
    "Content-Type": "application/json",
    ...(meetingToken ? { Authorization: `Bearer ${meetingToken}` } : {}),
    ...options.headers,
  };

  const method = (options.method || "GET").toUpperCase();
  const isGet = method === "GET";
  const callerSignal = options.signal;
  const maxAttempts = isGet ? GET_RETRY_DELAYS_MS.length + 1 : 1;
  let response;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    if (callerSignal?.aborted) throw callerSignal.reason || new Error("Request aborted");
    let timeoutController = null;
    let timeoutId = null;
    let signal = callerSignal;
    if (!signal) {
      timeoutController = new AbortController();
      signal = timeoutController.signal;
      timeoutId = setTimeout(
        () => timeoutController.abort(),
        isGet ? GET_ATTEMPT_TIMEOUT_MS : WRITE_ATTEMPT_TIMEOUT_MS
      );
    }
    try {
      response = await fetch(url, {
        ...options,
        signal,
        credentials: "include",
        headers,
      });
      break;
    } catch (error) {
      if (attempt < maxAttempts) {
        console.warn(`[API] ${method} ${path} unreachable (attempt ${attempt}/${maxAttempts}), retrying…`, error.message);
        await delay(GET_RETRY_DELAYS_MS[attempt - 1]);
        continue;
      }
      console.error("[API] Could not reach backend", {
        url,
        message: error.message,
      });
      throw unreachableError();
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
    }
  }

  const body = await response.json().catch(() => ({
    success: false,
    message: "Network response was invalid",
  }));
  if (!response.ok || body.success === false) {
    const requestError = new Error(body.message || "Request failed");
    requestError.status = response.status;
    throw requestError;
  }
  return body.data;
}

/**
 * Poll GET /api/health until the backend answers or the budget runs out.
 * This is how cold starts are handled properly: Render free-tier instances
 * sleep when idle and need up to ~a minute to wake, so callers should wait
 * here (with progress shown to the user) instead of failing instantly.
 *
 * @param {Object} [opts]
 * @param {({baseUrl?: string, timeoutMs?: number, intervalMs?: number, onStatus?: (status: "waiting"|"offline"|"online") => void})} [opts]
 * @returns {Promise<boolean>} true once the backend responded successfully
 */
export async function waitForBackend(opts = {}) {
  const {
    baseUrl = "",
    timeoutMs = 90000,
    intervalMs = 3000,
    onStatus,
  } = opts;
  const deadline = Date.now() + timeoutMs;

  for (;;) {
    if (isOffline()) {
      onStatus?.("offline");
      return false;
    }
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 10000);
    try {
      const response = await fetch(`${baseUrl}${API}/health`, {
        signal: controller.signal,
        credentials: "include",
      });
      if (response.ok) {
        const body = await response.json().catch(() => null);
        if (body?.success) {
          onStatus?.("online");
          return true;
        }
      }
    } catch {
      // Backend still asleep/unreachable — keep polling until deadline.
    } finally {
      clearTimeout(timeoutId);
    }
    if (Date.now() >= deadline) return false;
    onStatus?.("waiting");
    await delay(Math.min(intervalMs, Math.max(0, deadline - Date.now())));
  }
}
