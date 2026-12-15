import { useState, type ReactNode } from "react";
import { NavLink } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

const NAV_ITEMS = [
  { to: "/projects", label: "Projects & Tasks" },
  { to: "/teams", label: "Teams & Workload" },
  { to: "/timeline", label: "Timeline & Dependencies" },
  { to: "/reports", label: "Reporting Dashboard" },
];

export function Layout({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  return (
    <div className="app-shell">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      <header className="top-header">
        <div className="header-inner">
          <div className="brand-group">
            <span className="brand-mark" aria-hidden="true">
              PM
            </span>
            <div>
              <span className="brand-title">Enterprise PM</span>
              <span className="brand-sub">Milestone 3 Workspace</span>
            </div>
          </div>

          <button
            type="button"
            className="btn btn-secondary nav-toggle"
            aria-expanded={mobileMenuOpen}
            aria-controls="primary-navigation"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
          >
            {mobileMenuOpen ? "Close Menu" : "Menu"}
          </button>

          <nav
            id="primary-navigation"
            aria-label="Primary"
            className={`primary-nav ${mobileMenuOpen ? "is-open" : ""}`}
          >
            <ul className="nav-list">
              {NAV_ITEMS.map((item) => (
                <li key={item.to}>
                  <NavLink
                    to={item.to}
                    onClick={() => setMobileMenuOpen(false)}
                    className={({ isActive }) =>
                      `nav-link ${isActive ? "is-active" : ""}`
                    }
                  >
                    {item.label}
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>

          {user ? (
            <div className="user-controls">
              <div className="user-pill">
                <span className="user-name">{user.name}</span>
                <span className={`role-badge role-${user.role}`}>{user.role}</span>
              </div>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => void logout()}
              >
                Sign Out
              </button>
            </div>
          ) : null}
        </div>
      </header>

      <main id="main-content" tabIndex={-1} className="main-content">
        {children}
      </main>
    </div>
  );
}
