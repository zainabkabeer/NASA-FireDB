import { useState } from "react";
import { Bell, Menu, Search, Settings, X } from "lucide-react";

export default function Topbar({
  activePage,
  pageNames = [],
  onNavigate,
  onMenuClick
}) {
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [noticeOpen, setNoticeOpen] = useState(false);

  const normalized = query.trim().toLowerCase();
  const matches = normalized
    ? pageNames.filter((name) => name.toLowerCase().includes(normalized))
    : [];

  function handleSearchSubmit(event) {
    event.preventDefault();

    if (matches.length > 0) {
      onNavigate(matches[0]);
      setQuery("");
      setSearchOpen(false);
    }
  }

  return (
    <header className="topbar">
      <div className="topbar-left">
        <button
          type="button"
          className="menu-button"
          onClick={onMenuClick}
          aria-label="Open navigation"
        >
          <Menu size={21} />
        </button>

        <p className="breadcrumb">
          Workspace <span aria-hidden="true">/</span>{" "}
          <strong>{activePage}</strong>
        </p>
      </div>

      <div className="topbar-right">
        <div className="topbar-search">
          <form
            className="search-box"
            role="search"
            onSubmit={handleSearchSubmit}
          >
            <Search size={15} aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onFocus={() => setSearchOpen(true)}
              onBlur={() => setSearchOpen(false)}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  setQuery("");
                  event.currentTarget.blur();
                }
              }}
              placeholder="Jump to page..."
              aria-label="Jump to page"
              autoComplete="off"
            />
            {query ? (
              <button
                type="button"
                className="search-clear"
                aria-label="Clear page search"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => setQuery("")}
              >
                <X size={13} />
              </button>
            ) : null}
          </form>

          {searchOpen && normalized ? (
            <div className="search-results" role="listbox" aria-label="Pages">
              {matches.length > 0 ? (
                matches.slice(0, 6).map((name) => (
                  <button
                    key={name}
                    type="button"
                    role="option"
                    aria-selected="false"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => {
                      onNavigate(name);
                      setQuery("");
                      setSearchOpen(false);
                    }}
                  >
                    {name}
                  </button>
                ))
              ) : (
                <p className="search-empty">
                  No pages match &ldquo;{query.trim()}&rdquo;.
                </p>
              )}
            </div>
          ) : null}
        </div>

        <div className="notice-wrapper">
          <button
            type="button"
            className="notification-button"
            aria-label="Dataset notices"
            aria-expanded={noticeOpen}
            aria-controls="dataset-notices"
            onClick={() => setNoticeOpen((open) => !open)}
          >
            <Bell size={18} />
            <span className="notification-dot" aria-hidden="true" />
          </button>

          {noticeOpen ? (
            <div className="notice-popover" id="dataset-notices" role="status">
              <strong>Stored dataset only</strong>
              <p>
                This dashboard reads historical NASA FIRMS records from SQL
                Server. No live telemetry feed or alert subscription is
                configured.
              </p>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  onNavigate("Settings");
                  setNoticeOpen(false);
                }}
              >
                <Settings size={14} aria-hidden="true" />
                Open settings
              </button>
            </div>
          ) : null}
        </div>

        <div className="user-avatar" title="Academic database project">
          NF
        </div>
      </div>
    </header>
  );
}
