import { Suspense, lazy, useCallback, useEffect, useState } from "react";

import Sidebar from "./components/Sidebar";
import Topbar from "./components/Topbar";
import PageHeader from "./components/PageHeader";
import DatabaseStatus from "./components/DatabaseStatus";
import { PageSkeleton } from "./components/Feedback";

import { getHealth } from "./services/api";
import { applyTheme, usePreferences } from "./services/preferences";

const Dashboard = lazy(() => import("./pages/Dashboard"));
const GlobalFireMap = lazy(() => import("./pages/GlobalFireMap"));
const FireDetections = lazy(() => import("./pages/FireDetections"));
const AnalyticsReports = lazy(() => import("./pages/AnalyticsReports"));
const SatelliteMonitoring = lazy(() => import("./pages/SatelliteMonitoring"));
const DatabaseOverview = lazy(() => import("./pages/DatabaseOverview"));
const PerformanceBenchmark = lazy(() => import("./pages/PerformanceBenchmark"));
const QueryLaboratory = lazy(() => import("./pages/QueryLaboratory"));
const DistributedDatabase = lazy(() => import("./pages/DistributedDatabase"));
const DatasetManagement = lazy(() => import("./pages/DatasetManagement"));
const SecurityAdministration = lazy(() =>
  import("./pages/SecurityAdministration")
);
const Settings = lazy(() => import("./pages/Settings"));

const pages = {
  Dashboard,
  "Global Fire Map": GlobalFireMap,
  "Fire Detections": FireDetections,
  "Analytics & Reports": AnalyticsReports,
  "Satellite Monitoring": SatelliteMonitoring,
  "Database Overview": DatabaseOverview,
  "Performance Benchmark": PerformanceBenchmark,
  "Query Laboratory": QueryLaboratory,
  "Distributed Database": DistributedDatabase,
  "Dataset Management": DatasetManagement,
  "Security & Administration": SecurityAdministration,
  Settings
};

const PAGE_NAMES = Object.keys(pages);
const DEFAULT_PAGE = "Dashboard";

function pageFromHash() {
  const raw = window.location.hash.replace(/^#/, "");

  if (!raw) {
    return DEFAULT_PAGE;
  }

  try {
    const decoded = decodeURIComponent(raw);
    return PAGE_NAMES.includes(decoded) ? decoded : DEFAULT_PAGE;
  } catch {
    return DEFAULT_PAGE;
  }
}

async function fetchDatabaseStatus(signal, force = false) {
  const data = await getHealth({ signal, force });

  const traditional =
    data?.NASA_FireDB_Traditional?.status === "connected";
  const advanced = data?.NASA_FireDB_Advanced?.status === "connected";

  if (!traditional || !advanced) {
    throw new Error("One or both databases are unavailable.");
  }

  return data;
}

export default function App() {
  const preferences = usePreferences();
  const [activePage, setActivePage] = useState(pageFromHash);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [dbStatus, setDbStatus] = useState(null);
  const [apiError, setApiError] = useState("");
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    applyTheme(preferences.theme);
  }, [preferences.theme]);

  useEffect(() => {
    const onHashChange = () => setActivePage(pageFromHash());
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  const navigate = useCallback((name) => {
    if (!pages[name]) {
      return;
    }

    setActivePage(name);
    setSidebarOpen(false);

    const nextHash = `#${encodeURIComponent(name)}`;
    if (window.location.hash !== nextHash) {
      window.history.replaceState(null, "", nextHash);
    }
  }, []);

  const checkDatabases = useCallback(async (signal, force = false) => {
    try {
      const data = await fetchDatabaseStatus(signal, force);

      setDbStatus(data);
      setApiError("");
    } catch (error) {
      if (error?.name === "AbortError") {
        return;
      }

      setDbStatus(null);
      setApiError(error.message || "Unable to connect to backend.");
    } finally {
      if (!signal?.aborted) {
        setChecking(false);
      }
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;

    fetchDatabaseStatus(signal)
      .then((data) => {
        if (signal.aborted) return;
        setDbStatus(data);
        setApiError("");
      })
      .catch((error) => {
        if (signal.aborted || error?.name === "AbortError") return;
        setDbStatus(null);
        setApiError(error.message || "Unable to connect to backend.");
      })
      .finally(() => {
        if (!signal.aborted) {
          setChecking(false);
        }
      });

    return () => controller.abort();
  }, []);

  const retryHealth = useCallback(() => {
    setChecking(true);
    setApiError("");
    checkDatabases(undefined, true);
  }, [checkDatabases]);

  const connected =
    dbStatus?.NASA_FireDB_Traditional?.status === "connected" &&
    dbStatus?.NASA_FireDB_Advanced?.status === "connected";

  const ActivePage = pages[activePage] || Dashboard;

  return (
    <div className="app-layout">
      <Sidebar
        activePage={activePage}
        onNavigate={navigate}
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
      />

      <main className="main-content">
        <Topbar
          activePage={activePage}
          pageNames={PAGE_NAMES}
          onNavigate={navigate}
          onMenuClick={() => setSidebarOpen(true)}
        />

        <div className="page-content">
          <PageHeader
            title={activePage}
            description="Historical NASA FIRMS fire observations from SQL Server"
          />

          <DatabaseStatus
            checking={checking}
            connected={connected}
            error={apiError}
            onRetry={retryHealth}
          />

          <Suspense fallback={<PageSkeleton />}>
            <ActivePage />
          </Suspense>

          <footer className="page-footer">
            <span>NASA-FireDB · Global Wildfire Intelligence Platform</span>
            <span>Academic Database Project · Read-only stored data</span>
          </footer>
        </div>
      </main>
    </div>
  );
}
