"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import {
  BarChart3,
  BriefcaseBusiness,
  Camera,
  ChevronLeft,
  ChevronRight,
  LayoutDashboard,
  Menu,
  Package,
  ReceiptText,
  Settings,
  ShoppingCart,
  Sparkles,
  Store,
  X,
} from "lucide-react";
import { getHealth } from "../../lib/api";

const NAV_ITEMS = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/billing", label: "Billing & POS", icon: ShoppingCart },
  { href: "/inventory", label: "Inventory", icon: Package },
  { href: "/transactions", label: "Transactions", icon: ReceiptText },
  { href: "/cctv", label: "CCTV Analytics", icon: Camera },
  { href: "/business-reports", label: "Business Reports", icon: BriefcaseBusiness },
  { href: "/insights", label: "AI Insights", icon: Sparkles },
  { href: "/reports", label: "Daily Summary", icon: BarChart3 },
  { href: "/settings", label: "Settings", icon: Settings },
];

export function Sidebar() {
  const pathname = usePathname();
  const [apiOnline, setApiOnline] = useState<boolean | null>(null);
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    let active = true;
    getHealth()
      .then(() => {
        if (active) setApiOnline(true);
      })
      .catch(() => {
        if (active) setApiOnline(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  return (
    <>
      <div className="mobile-topbar">
        <div className="sidebar-brand">
          <div className="sidebar-logo">
            <Store size={20} strokeWidth={2.4} />
          </div>
          <div>
            <h2>Samita Retail</h2>
            <p className="sidebar-subtitle">Smart Store OS</p>
          </div>
        </div>
        <button
          type="button"
          className="btn btn--secondary btn--sm"
          onClick={() => setMobileOpen((prev) => !prev)}
          aria-label="Toggle navigation menu"
        >
          {mobileOpen ? <X size={18} /> : <Menu size={18} />}
        </button>
      </div>

      {mobileOpen ? (
        <div
          className="mobile-backdrop"
          onClick={() => setMobileOpen(false)}
          aria-hidden="true"
        />
      ) : null}

      <aside
        className={[
          "sidebar",
          collapsed ? "sidebar--collapsed" : "",
          mobileOpen ? "sidebar--mobile-open" : "",
        ]
          .filter(Boolean)
          .join(" ")}
      >
        <div className="sidebar-top-row">
          <div className="sidebar-brand">
            <div className="sidebar-logo">
              <Store size={20} strokeWidth={2.4} />
            </div>
            {!collapsed ? (
              <div>
                <h2>Samita Retail</h2>
                <p className="sidebar-subtitle">Smart Store OS</p>
              </div>
            ) : null}
          </div>

          <button
            type="button"
            className="sidebar-collapse-btn"
            onClick={() => setCollapsed((prev) => !prev)}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
          </button>
        </div>

        <nav className="sidebar-nav" aria-label="Main navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive =
              pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                title={collapsed ? item.label : undefined}
                className={isActive ? "nav-link nav-link--active" : "nav-link"}
              >
                <span className="nav-icon-wrap">
                  <Icon size={17} strokeWidth={2.2} />
                </span>
                {!collapsed ? <span>{item.label}</span> : null}
              </Link>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          <span
            className={
              apiOnline === false
                ? "sidebar-pill sidebar-pill--offline"
                : "sidebar-pill"
            }
            title={
              apiOnline === null
                ? "Connecting to database..."
                : apiOnline
                  ? "Database Connected"
                  : "Backend API Offline"
            }
          >
            <span className="status-dot" />
            {!collapsed
              ? apiOnline === null
                ? "Connecting..."
                : apiOnline
                  ? "Store Online"
                  : "API Offline"
              : null}
          </span>
        </div>
      </aside>
    </>
  );
}
