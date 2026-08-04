import { useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../hooks/useAuth.js";
import { Icon } from "../components/Icon.jsx";
import { ICON_PATHS } from "../utils/iconPaths.js";

const NAV_ITEMS = [
  { to: "/admin", end: true, label: "Dashboard", icon: ICON_PATHS.dashboard },
  { to: "/admin/pos", label: "POS", icon: ICON_PATHS.pos },
  { to: "/admin/products", label: "Products", icon: ICON_PATHS.products },
  { to: "/admin/categories", label: "Categories", icon: ICON_PATHS.categories },
  { to: "/admin/coupons", label: "Coupons", icon: ICON_PATHS.tag },
  { to: "/admin/users", label: "Users", icon: ICON_PATHS.users },
  { to: "/admin/sales", label: "Sales", icon: ICON_PATHS.sales },
  { to: "/admin/orders", label: "Orders", icon: ICON_PATHS.orders },
  { to: "/admin/settings", label: "Settings", icon: ICON_PATHS.settings },
];

const linkClass = ({ isActive }) =>
  `flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
    isActive
      ? "bg-indigo-600 text-white shadow-sm shadow-indigo-600/30"
      : "text-neutral-600 hover:bg-indigo-50 hover:text-indigo-700"
  }`;

function SidebarContent({ onNavigate }) {
  return (
    <>
      <div className="mb-6 px-3">
        <div className="flex items-center gap-2">
          <img src="/logo.webp" alt="" className="h-12 w-auto lg:h-14" />
          <span className="text-lg font-semibold tracking-tight text-neutral-900">TheUniqPick</span>
        </div>
        <span className="mt-2 inline-block rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wide text-indigo-700">
          Admin
        </span>
      </div>
      <nav className="space-y-1">
        {NAV_ITEMS.map(({ to, end, label, icon }) => (
          <NavLink key={to} to={to} end={end} onClick={onNavigate} className={linkClass}>
            <Icon path={icon} />
            {label}
          </NavLink>
        ))}
      </nav>
    </>
  );
}

export function AdminLayout() {
  const { user, logout } = useAuth();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [lastPathname, setLastPathname] = useState(location.pathname);

  if (location.pathname !== lastPathname) {
    setLastPathname(location.pathname);
    setSidebarOpen(false);
  }

  return (
    <div className="flex h-screen overflow-hidden bg-neutral-50">
      <aside className="hidden w-56 shrink-0 overflow-y-auto border-r border-neutral-200 bg-white p-4 lg:block">
        <SidebarContent />
      </aside>

      {sidebarOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="fixed inset-0 bg-black/40" onClick={() => setSidebarOpen(false)} />
          <aside className="relative flex h-full w-64 max-w-[80vw] flex-col overflow-y-auto bg-white p-4 shadow-xl">
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              aria-label="Close menu"
              className="absolute right-3 top-3 rounded-md p-1.5 text-neutral-500 hover:bg-neutral-100"
            >
              <Icon path={ICON_PATHS.close} className="h-5 w-5" />
            </button>
            <SidebarContent onNavigate={() => setSidebarOpen(false)} />
          </aside>
        </div>
      )}

      <div className="flex flex-1 flex-col overflow-hidden">
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-neutral-200 bg-white px-4 py-3 sm:px-6 sm:py-4">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open menu"
              className="shrink-0 rounded-md p-1.5 text-neutral-600 hover:bg-neutral-100 lg:hidden"
            >
              <Icon path={ICON_PATHS.menu} className="h-6 w-6" />
            </button>
            <p className="truncate text-sm text-neutral-500">Signed in as {user?.firstName ?? user?.email}</p>
          </div>
          <button
            onClick={logout}
            className="shrink-0 rounded-md px-3 py-1.5 text-sm font-medium text-neutral-600 hover:bg-red-50 hover:text-red-600"
          >
            Logout
          </button>
        </header>
        <main className="flex-1 overflow-y-auto p-4 sm:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
