import {
  BarChart3,
  Code2,
  Database,
  Flame,
  Gauge,
  LayoutDashboard,
  Map,
  Network,
  Satellite,
  Settings,
  ShieldCheck,
  Upload,
  X
} from "lucide-react";

const groups = [
  {
    title: "MAIN MENU",
    items: [
      ["Dashboard", LayoutDashboard],
      ["Global Fire Map", Map],
      ["Fire Detections", Flame],
      ["Analytics & Reports", BarChart3],
      ["Satellite Monitoring", Satellite]
    ]
  },
  {
    title: "DATABASE LAB",
    items: [
      ["Database Overview", Database],
      ["Performance Benchmark", Gauge],
      ["Query Laboratory", Code2],
      ["Distributed Database", Network]
    ]
  },
  {
    title: "MANAGEMENT",
    items: [
      ["Dataset Management", Upload],
      ["Security & Administration", ShieldCheck],
      ["Settings", Settings]
    ]
  }
];

export default function Sidebar({ activePage, onNavigate, open, onClose }) {
  return (
    <>
      {open ? (
        <div
          className="sidebar-overlay"
          onClick={onClose}
          aria-hidden="true"
        />
      ) : null}

      <aside
        className={`sidebar ${open ? "sidebar-open" : ""}`.trim()}
        aria-label="Primary navigation"
      >
        <div className="brand">
          <div className="brand-logo" aria-hidden="true">
            <Satellite size={22} />
          </div>
          <div>
            <h1>NASA-FireDB</h1>
            <span>WILDFIRE INTELLIGENCE</span>
          </div>
          <button
            type="button"
            className="close-sidebar"
            onClick={onClose}
            aria-label="Close navigation"
          >
            <X size={20} />
          </button>
        </div>

        <nav className="sidebar-content" aria-label="Pages">
          {groups.map((group) => (
            <div className="nav-group" key={group.title}>
              <p className="nav-heading">{group.title}</p>
              {group.items.map(([name, Icon]) => {
                const active = activePage === name;

                return (
                  <button
                    key={name}
                    type="button"
                    className={`nav-item ${active ? "active" : ""}`.trim()}
                    onClick={() => {
                      onNavigate(name);
                      onClose();
                    }}
                    aria-current={active ? "page" : undefined}
                  >
                    <Icon size={17} aria-hidden="true" />
                    <span>{name}</span>
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="sidebar-footer">
          <div className="system-status">
            <span className="status-dot" aria-hidden="true" />
            Frontend running
          </div>
          <p>NASA-FireDB · Academic Project</p>
        </div>
      </aside>
    </>
  );
}
