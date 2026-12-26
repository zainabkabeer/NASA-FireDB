import { useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Database,
  Monitor,
  RefreshCw,
  RotateCcw,
  Save,
  Settings as SettingsIcon
} from "lucide-react";

import { ErrorAlert, LoadingChip, NoticeBanner } from "../components/Feedback";
import { useApiResource } from "../hooks/useApiResource";
import { getHealth } from "../services/api";
import {
  DATABASES,
  DEFAULT_PREFERENCES,
  PAGE_SIZES,
  REFRESH_INTERVALS,
  THEMES,
  resetPreferences,
  savePreferences,
  usePreferences
} from "../services/preferences";

const refreshLabels = {
  0: "Manual refresh only",
  30: "Every 30 seconds",
  60: "Every minute",
  300: "Every 5 minutes"
};

const themeLabels = {
  dark: "Dark",
  light: "Light"
};

export default function Settings() {
  const preferences = usePreferences();

  const [form, setForm] = useState(preferences);
  const [status, setStatus] = useState("");

  const health = useApiResource(
    ({ signal, force }) => getHealth({ signal, force }),
    []
  );

  const dirty =
    form.defaultDatabase !== preferences.defaultDatabase ||
    Number(form.pageSize) !== Number(preferences.pageSize) ||
    Number(form.refreshInterval) !== Number(preferences.refreshInterval) ||
    form.theme !== preferences.theme;

  function update(key, value) {
    setForm((current) => ({ ...current, [key]: value }));
    setStatus("");
  }

  function handleSave() {
    const saved = savePreferences(form);
    setForm(saved);
    setStatus("Preferences saved in this browser.");
  }

  function handleReset() {
    const confirmed = window.confirm(
      "Reset all display preferences to their defaults? " +
        "This only affects settings stored in this browser."
    );

    if (!confirmed) return;

    const saved = resetPreferences();
    setForm(saved);
    setStatus("Preferences reset to defaults.");
  }

  function databaseHealth(name) {
    if (health.loading) return { label: "Checking...", color: "var(--muted)" };
    if (health.error) return { label: "Unavailable", color: "var(--danger)" };

    const entry = health.data?.[name];

    if (!entry) return { label: "Unknown", color: "var(--muted)" };

    if (entry.status === "connected") {
      return { label: "Connected", color: "var(--success)" };
    }

    return { label: "Disconnected", color: "var(--danger)" };
  }

  return (
    <div className="page-stack">
      <section className="panel">
        <div className="panel-heading">
          <div>
            <h2>Settings</h2>
            <p>
              Configure local dashboard preferences. Values are stored in this
              browser and applied across pages.
            </p>
          </div>

          <div className="toolbar-end" style={{ marginLeft: 0 }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={handleReset}
            >
              <RotateCcw size={15} aria-hidden="true" />
              Reset to defaults
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={handleSave}
              disabled={!dirty}
            >
              <Save size={15} aria-hidden="true" />
              Save preferences
            </button>
          </div>
        </div>

        {status ? (
          <NoticeBanner tone="success" icon={CheckCircle2}>
            {status}
          </NoticeBanner>
        ) : null}

        {dirty ? (
          <div style={{ marginTop: 12 }}>
            <NoticeBanner tone="warning" icon={AlertCircle}>
              You have unsaved changes. Choose Save preferences to apply them
              across the dashboard.
            </NoticeBanner>
          </div>
        ) : null}

        <div className="settings-grid" style={{ marginTop: 16 }}>
          <div className="stack">
            <div className="settings-section">
              <h3>
                <Database size={17} color="var(--accent)" aria-hidden="true" />
                Data Source
              </h3>

              <label className="field" htmlFor="default-database">
                <span>Default database</span>
                <select
                  id="default-database"
                  className="select"
                  value={form.defaultDatabase}
                  onChange={(event) =>
                    update("defaultDatabase", event.target.value)
                  }
                  style={{ minWidth: 0 }}
                >
                  {DATABASES.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>

              <p className="note" style={{ marginTop: 0 }}>
                Used as the starting database on monitoring and dataset pages.
                Every page still offers its own selector.
              </p>

              <div className="stack-sm">
                {DATABASES.map((name) => {
                  const item = databaseHealth(name);

                  return (
                    <div
                      key={name}
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        gap: 10,
                        fontSize: 12,
                        color: "var(--muted)"
                      }}
                    >
                      <span>{name}</span>
                      <span style={{ color: item.color }}>
                        ● {item.label}
                      </span>
                    </div>
                  );
                })}
              </div>

              {health.loading ? (
                <LoadingChip label="Checking database connections..." />
              ) : null}

              {health.error ? (
                <ErrorAlert
                  title="Connection check failed"
                  message={health.error}
                  onRetry={health.reload}
                />
              ) : null}

              <div>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={health.reload}
                  disabled={health.loading}
                >
                  <RefreshCw
                    size={14}
                    className={health.loading ? "spin" : undefined}
                    aria-hidden="true"
                  />
                  {health.loading ? "Checking..." : "Re-check connections"}
                </button>
              </div>
            </div>

            <div className="settings-section">
              <h3>
                <Monitor size={17} color="var(--accent)" aria-hidden="true" />
                Appearance
              </h3>

              <label className="field" htmlFor="theme">
                <span>Theme</span>
                <select
                  id="theme"
                  className="select"
                  value={form.theme}
                  onChange={(event) => update("theme", event.target.value)}
                  style={{ minWidth: 0 }}
                >
                  {THEMES.map((theme) => (
                    <option key={theme} value={theme}>
                      {themeLabels[theme]}
                    </option>
                  ))}
                </select>
              </label>

              <p className="note" style={{ marginTop: 0 }}>
                Choose the dashboard color scheme. Saved with your preferences
                and applied across pages. Dark remains the default.
              </p>
            </div>
          </div>

          <div className="stack">
            <div className="settings-section">
              <h3>
                <SettingsIcon
                  size={17}
                  color="var(--accent)"
                  aria-hidden="true"
                />
                Display
              </h3>

              <label className="field" htmlFor="page-size">
                <span>Fire detection page size</span>
                <select
                  id="page-size"
                  className="select"
                  value={form.pageSize}
                  onChange={(event) =>
                    update("pageSize", Number(event.target.value))
                  }
                  style={{ minWidth: 0 }}
                >
                  {PAGE_SIZES.map((size) => (
                    <option key={size} value={size}>
                      {size} records
                    </option>
                  ))}
                </select>
              </label>

              <p className="note" style={{ marginTop: 0 }}>
                Applied when the Fire Detections page loads after saving.
              </p>

              <label className="field" htmlFor="refresh-interval">
                <span>Dashboard auto-refresh</span>
                <select
                  id="refresh-interval"
                  className="select"
                  value={form.refreshInterval}
                  onChange={(event) =>
                    update("refreshInterval", Number(event.target.value))
                  }
                  style={{ minWidth: 0 }}
                >
                  {REFRESH_INTERVALS.map((seconds) => (
                    <option key={seconds} value={seconds}>
                      {refreshLabels[seconds]}
                    </option>
                  ))}
                </select>
              </label>

              <p className="note" style={{ marginTop: 0 }}>
                When enabled, the Dashboard reloads its statistics on this
                interval while it is open. In-flight requests are cancelled
                when you leave the page.
              </p>
            </div>

            <div className="settings-section subtle">
              <h3 style={{ color: "var(--text)" }}>Storage</h3>
              <p style={{ margin: 0 }}>
                Preferences are saved to this browser&apos;s local storage (
                <code className="code">nasa-firedb.preferences.v1</code>). No
                passwords, connection strings, or server settings are stored,
                and nothing in SQL Server is modified.
              </p>
              <p style={{ margin: 0 }}>
                Defaults: {DEFAULT_PREFERENCES.defaultDatabase},{" "}
                {DEFAULT_PREFERENCES.pageSize} records per page,{" "}
                {refreshLabels[DEFAULT_PREFERENCES.refreshInterval]},{" "}
                {themeLabels[DEFAULT_PREFERENCES.theme]} theme.
              </p>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
