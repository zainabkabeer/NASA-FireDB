import { useEffect, useState } from "react";

const STORAGE_KEY = "nasa-firedb.preferences.v1";
const CHANGE_EVENT = "nasa-firedb-preferences-change";

export const DATABASES = [
  "NASA_FireDB_Traditional",
  "NASA_FireDB_Advanced"
];

export const PAGE_SIZES = [10, 25, 50, 100];
export const REFRESH_INTERVALS = [0, 30, 60, 300];
export const THEMES = ["dark", "light"];

export const DEFAULT_PREFERENCES = {
  defaultDatabase: "NASA_FireDB_Advanced",
  pageSize: 10,
  refreshInterval: 0,
  theme: "dark"
};

function normalizePreferences(value) {
  const preferences = {
    ...DEFAULT_PREFERENCES,
    ...(value && typeof value === "object" ? value : {})
  };

  if (!DATABASES.includes(preferences.defaultDatabase)) {
    preferences.defaultDatabase = DEFAULT_PREFERENCES.defaultDatabase;
  }

  const pageSize = Number(preferences.pageSize);

  preferences.pageSize = PAGE_SIZES.includes(pageSize)
    ? pageSize
    : DEFAULT_PREFERENCES.pageSize;

  const refreshInterval = Number(preferences.refreshInterval);

  preferences.refreshInterval = REFRESH_INTERVALS.includes(refreshInterval)
    ? refreshInterval
    : DEFAULT_PREFERENCES.refreshInterval;

  if (!THEMES.includes(preferences.theme)) {
    preferences.theme = DEFAULT_PREFERENCES.theme;
  }

  return preferences;
}

export function loadPreferences() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);

    if (!raw) {
      return { ...DEFAULT_PREFERENCES };
    }

    return normalizePreferences(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_PREFERENCES };
  }
}

export function applyTheme(theme) {
  const resolved = THEMES.includes(theme) ? theme : DEFAULT_PREFERENCES.theme;

  if (typeof document !== "undefined") {
    document.documentElement.dataset.theme = resolved;
    document.documentElement.style.colorScheme = resolved;
  }

  return resolved;
}

export function savePreferences(value) {
  const preferences = normalizePreferences(value);

  try {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(preferences)
    );
  } catch {
    // Storage can be unavailable in private browsing; settings still
    // apply for the current render.
  }

  window.dispatchEvent(new CustomEvent(CHANGE_EVENT, {
    detail: preferences
  }));

  return preferences;
}

export function resetPreferences() {
  return savePreferences(DEFAULT_PREFERENCES);
}

export function usePreferences() {
  const [preferences, setPreferences] = useState(loadPreferences);

  useEffect(() => {
    const update = () => setPreferences(loadPreferences());

    window.addEventListener(CHANGE_EVENT, update);

    return () => {
      window.removeEventListener(CHANGE_EVENT, update);
    };
  }, []);

  return preferences;
}
