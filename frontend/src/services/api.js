const API_URL = (
  import.meta.env.VITE_API_URL || "http://127.0.0.1:8000"
).replace(/\/+$/, "");

const DEFAULT_CACHE_TTL_MS = 60_000;
const DEFAULT_TIMEOUT_MS = 120_000;
const BACKEND_UNREACHABLE_MESSAGE =
  `Unable to reach the backend at ${API_URL}. ` +
  "Make sure the FastAPI server is running on port 8000.";

// Small client-side cache for GET responses. The FireRecords dataset is
// historical and read-only, so re-visiting a page within the TTL can reuse
// the previous response instead of issuing a duplicate request.
const responseCache = new Map();

// In-flight GET requests are shared by identical cache keys. A component
// abort only detaches that caller; the underlying fetch is cancelled when
// no subscribers remain.
const inflightRequests = new Map();

export function isAbortError(error) {
  return Boolean(error) && error.name === "AbortError";
}

function makeAbortError(message = "Request cancelled") {
  const error = new Error(message);
  error.name = "AbortError";
  return error;
}

function readCache(key) {
  const entry = responseCache.get(key);

  if (!entry) {
    return null;
  }

  if (entry.expiresAt <= Date.now()) {
    responseCache.delete(key);
    return null;
  }

  return entry.data;
}

function writeCache(key, data, ttlMs) {
  if (!ttlMs || ttlMs <= 0) {
    return;
  }

  // Keep the cache comfortably bounded even during a long session.
  if (responseCache.size >= 120) {
    const oldestKey = responseCache.keys().next().value;
    responseCache.delete(oldestKey);
  }

  responseCache.set(key, {
    expiresAt: Date.now() + ttlMs,
    data
  });
}

function abortWithReason(controller, reason) {
  if (!controller.signal.aborted) {
    controller.abort(reason);
  }
}

function reasonFromController(controller, fallbackMessage) {
  const reason = controller.signal.reason;
  return reason instanceof Error ? reason : makeAbortError(fallbackMessage);
}

async function parseResponse(response) {
  const text = await response.text();
  let data = null;

  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }

  if (!response.ok) {
    const message =
      (data && (data.detail || data.message)) ||
      `Server error: ${response.status}`;
    const error = new Error(message);
    error.status = response.status;
    error.payload = data;
    throw error;
  }

  if (data === null) {
    throw new Error("The server returned an invalid response.");
  }

  if (data && data.status === "error") {
    const error = new Error(data.message || "API request failed");
    error.payload = data;
    throw error;
  }

  return data;
}

function getJSON(key, url, options = {}) {
  const {
    signal,
    force = false,
    cacheTtlMs = DEFAULT_CACHE_TTL_MS,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    useCache = true
  } = options;

  if (useCache && !force) {
    const cached = readCache(key);

    if (cached !== null) {
      return Promise.resolve(cached);
    }
  }

  let shared = !force ? inflightRequests.get(key) : null;

  if (!shared) {
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => {
      abortWithReason(
        controller,
        new DOMException("The request timed out.", "TimeoutError")
      );
    }, timeoutMs);

    const entry = {
      controller,
      subscribers: new Set(),
      promise: null
    };

    entry.promise = (async () => {
      try {
        let response;

        try {
          response = await fetch(url, {
            method: "GET",
            signal: controller.signal,
            headers: { Accept: "application/json" }
          });
        } catch {
          if (controller.signal.aborted) {
            throw reasonFromController(controller, "Request cancelled");
          }

          throw new Error(BACKEND_UNREACHABLE_MESSAGE);
        }

        const data = await parseResponse(response);

        if (useCache) {
          writeCache(key, data, cacheTtlMs);
        }

        return data;
      } finally {
        window.clearTimeout(timeoutId);

        if (inflightRequests.get(key) === entry) {
          inflightRequests.delete(key);
        }
      }
    })();

    // Avoid unhandled rejections when every subscriber has detached.
    entry.promise.catch(() => {});

    inflightRequests.set(key, entry);
    shared = entry;
  }

  return new Promise((resolve, reject) => {
    let settled = false;
    const subscriber = {};

    const detach = () => {
      shared.subscribers.delete(subscriber);

      if (signal) {
        signal.removeEventListener("abort", onAbort);
      }
    };

    const cancelSharedIfUnused = () => {
      if (
        shared.subscribers.size === 0 &&
        inflightRequests.get(key) === shared
      ) {
        inflightRequests.delete(key);
        abortWithReason(shared.controller, makeAbortError("Request cancelled"));
      }
    };

    const onAbort = () => {
      if (settled) return;
      settled = true;
      detach();
      cancelSharedIfUnused();
      reject(makeAbortError("Request cancelled"));
    };

    shared.subscribers.add(subscriber);

    if (signal) {
      if (signal.aborted) {
        onAbort();
        return;
      }

      signal.addEventListener("abort", onAbort, { once: true });
    }

    shared.promise.then(
      (data) => {
        if (settled) return;
        settled = true;
        detach();
        resolve(data);
      },
      (error) => {
        if (settled) return;
        settled = true;
        detach();
        reject(error);
      }
    );
  });
}

function buildUrl(path, params = {}) {
  const search = new URLSearchParams();

  Object.entries(params).forEach(([key, value]) => {
    if (value === undefined || value === null || value === "") {
      return;
    }

    search.set(key, String(value));
  });

  const query = search.toString();
  return `${API_URL}${path}${query ? `?${query}` : ""}`;
}

export const getHealth = ({ signal, force = false } = {}) =>
  getJSON("health", `${API_URL}/api/health`, {
    signal,
    force,
    cacheTtlMs: 5_000,
    timeoutMs: 20_000
  });

export const getDatabaseOverview = ({ signal, force = false } = {}) =>
  getJSON("database-overview", `${API_URL}/api/database-overview`, {
    signal,
    force
  });

export const getSatelliteMonitoring = ({
  database = "NASA_FireDB_Advanced",
  signal,
  force = false
} = {}) => {
  const path = buildUrl("/api/satellite-monitoring", { database });
  return getJSON(`satellite-monitoring:${path}`, path, {
    signal,
    force
  });
};

export const getSatelliteSummary = ({
  database = "NASA_FireDB_Advanced",
  signal,
  force = false
} = {}) => {
  const path = buildUrl("/api/satellite-monitoring/summary", { database });
  return getJSON(`satellite-summary:${path}`, path, {
    signal,
    force
  });
};

export const getDatabaseManagement = ({
  database = "NASA_FireDB_Advanced",
  signal,
  force = false
} = {}) => {
  const path = buildUrl("/api/database-management", { database });
  return getJSON(`database-management:${path}`, path, {
    signal,
    force
  });
};

export const getDistributedStatus = ({ signal, force = false } = {}) =>
  getJSON("distributed-status", `${API_URL}/api/distributed-status`, {
    signal,
    force
  });

export const getSecurityOverview = ({ signal, force = false } = {}) =>
  getJSON("security-overview", `${API_URL}/api/security-overview`, {
    signal,
    force
  });

export const getAnalytics = ({
  database = "NASA_FireDB_Advanced",
  satellite = "",
  signal,
  force = false
} = {}) => {
  const path = buildUrl("/api/analytics", { database, satellite });
  return getJSON(`analytics:${path}`, path, {
    signal,
    force
  });
};

export const getAnalyticsSummary = ({
  database = "NASA_FireDB_Advanced",
  signal,
  force = false
} = {}) => {
  const path = buildUrl("/api/analytics/summary", { database });
  return getJSON(`analytics-summary:${path}`, path, {
    signal,
    force
  });
};

export const getFireDetections = ({
  database = "NASA_FireDB_Advanced",
  limit = 10,
  offset = 0,
  startDate = "",
  endDate = "",
  sample = false,
  signal,
  force = false
} = {}) => {
  const path = buildUrl("/api/fire-detections", {
    database,
    limit,
    offset,
    start_date: startDate,
    end_date: endDate,
    sample: sample ? "true" : ""
  });

  return getJSON(`fire-detections:${path}`, path, {
    signal,
    force
  });
};

export const getPerformanceBenchmark = ({ runs = 3, signal } = {}) => {
  const path = buildUrl("/api/performance-benchmark", { runs });

  // Benchmarks are live measurements: never cache or reuse a response.
  return getJSON(`benchmark:${path}`, path, {
    signal,
    useCache: false,
    force: true,
    timeoutMs: 300_000
  });
};

export async function runQuery({
  database = "NASA_FireDB_Advanced",
  query,
  maxRows = 1000,
  signal
} = {}) {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => {
    abortWithReason(
      controller,
      new DOMException("The query timed out.", "TimeoutError")
    );
  }, 60_000);

  const onAbort = () => {
    abortWithReason(controller, makeAbortError("Query cancelled"));
  };

  if (signal) {
    if (signal.aborted) {
      window.clearTimeout(timeoutId);
      throw makeAbortError("Query cancelled");
    }

    signal.addEventListener("abort", onAbort, { once: true });
  }

  try {
    let response;

    try {
      response = await fetch(`${API_URL}/api/query`, {
        method: "POST",
        signal: controller.signal,
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          database,
          query,
          max_rows: maxRows
        })
      });
    } catch {
      if (controller.signal.aborted) {
        throw reasonFromController(controller, "Query cancelled");
      }

      throw new Error(BACKEND_UNREACHABLE_MESSAGE);
    }

    let data = null;
    const text = await response.text();

    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = null;
      }
    }

    if (!response.ok) {
      throw new Error(
        (data && (data.detail || data.message)) ||
          `Server returned HTTP ${response.status}.`
      );
    }

    if (!data) {
      throw new Error("The server returned an invalid response.");
    }

    if (data.status !== "success") {
      const error = new Error(data.message || "Query execution failed.");
      error.executionMs = data.execution_ms ?? null;
      throw error;
    }

    return data;
  } finally {
    window.clearTimeout(timeoutId);

    if (signal) {
      signal.removeEventListener("abort", onAbort);
    }
  }
}

export { API_URL };
