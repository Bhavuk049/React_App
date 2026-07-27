import { useState } from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import { useAuth } from "../hooks/useAuth.js";
import { useCart } from "../hooks/useCart.js";
import { Icon } from "./Icon.jsx";
import { ICON_PATHS } from "../utils/iconPaths.js";

const navLinkClass = ({ isActive }) =>
  `text-sm font-medium transition-colors ${
    isActive ? "text-rose-600" : "text-neutral-500 hover:text-rose-600"
  }`;

function SearchForm({ onSubmit, className = "" }) {
  const [term, setTerm] = useState("");

  function handleSubmit(e) {
    e.preventDefault();
    onSubmit(term);
  }

  return (
    <form onSubmit={handleSubmit} className={`relative ${className}`}>
      <Icon
        path={ICON_PATHS.search}
        className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400"
      />
      <input
        type="search"
        value={term}
        onChange={(e) => setTerm(e.target.value)}
        placeholder="Search products..."
        className="w-full rounded-full border border-neutral-200 bg-white py-1.5 pl-9 pr-3 text-sm text-neutral-700 placeholder:text-neutral-400 focus:border-rose-300 focus:outline-none"
      />
    </form>
  );
}

export function Header() {
  const { user, logout } = useAuth();
  const { totalItems } = useCart();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);

  function handleSearch(term) {
    setMenuOpen(false);
    navigate(term.trim() ? `/products?search=${encodeURIComponent(term.trim())}` : "/products");
  }

  function handleLogout() {
    setMenuOpen(false);
    logout();
  }

  return (
    <header className="sticky top-0 z-30 border-b border-rose-200 bg-gradient-to-r from-rose-200 via-pink-100 to-rose-200 shadow-sm shadow-rose-200/40">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-2 sm:px-6 lg:px-8">
        <Link to="/" className="flex items-center gap-2">
          <img src="/logo.webp" alt="" className="h-16 w-auto" />
          <span className="font-display text-xl font-semibold tracking-tight text-neutral-900">TheUniqPick</span>
        </Link>

        <nav className="hidden items-center gap-8 sm:flex">
          <NavLink to="/" end className={navLinkClass}>
            Home
          </NavLink>
          <NavLink to="/products" className={navLinkClass}>
            Shop
          </NavLink>
        </nav>

        <SearchForm onSubmit={handleSearch} className="hidden max-w-xs flex-1 sm:block" />

        <div className="hidden items-center gap-5 sm:flex">
          <Link to="/cart" className="relative text-sm font-medium text-neutral-600 hover:text-rose-600">
            Cart
            {totalItems > 0 && (
              <span className="absolute -right-3 -top-2 flex h-4 w-4 items-center justify-center rounded-full bg-rose-500 text-[10px] font-semibold text-white">
                {totalItems}
              </span>
            )}
          </Link>

          {user ? (
            <div className="flex items-center gap-4">
              {user.role === "ADMIN" && (
                <Link to="/admin" className="text-sm font-medium text-neutral-600 hover:text-rose-600">
                  Admin
                </Link>
              )}
              {user.role === "CUSTOMER" && (
                <Link to="/orders" className="text-sm font-medium text-neutral-600 hover:text-rose-600">
                  Orders
                </Link>
              )}
              {user.role === "CUSTOMER" && (
                <Link
                  to="/account"
                  title="My account"
                  aria-label="My account"
                  className="inline-flex rounded-full p-1 text-neutral-600 hover:bg-rose-50 hover:text-rose-600"
                >
                  <svg viewBox="0 0 20 20" fill="currentColor" className="h-5 w-5" aria-hidden="true">
                    <path
                      fillRule="evenodd"
                      d="M10 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm-7 8a7 7 0 1 1 14 0 1 1 0 0 1-1 1H4a1 1 0 0 1-1-1Z"
                      clipRule="evenodd"
                    />
                  </svg>
                </Link>
              )}
              <button onClick={logout} className="text-sm font-medium text-neutral-600 hover:text-rose-600">
                Logout
              </button>
            </div>
          ) : (
            <Link to="/login" className="text-sm font-medium text-neutral-600 hover:text-rose-600">
              Login
            </Link>
          )}
        </div>

        <div className="flex items-center gap-4 sm:hidden">
          <Link to="/cart" className="relative text-neutral-600 hover:text-rose-600">
            <Icon path={ICON_PATHS.cart} className="h-6 w-6" />
            {totalItems > 0 && (
              <span className="absolute -right-2 -top-2 flex h-4 w-4 items-center justify-center rounded-full bg-rose-500 text-[10px] font-semibold text-white">
                {totalItems}
              </span>
            )}
          </Link>
          <button
            type="button"
            onClick={() => setMenuOpen((open) => !open)}
            aria-label={menuOpen ? "Close menu" : "Open menu"}
            className="text-neutral-700"
          >
            <Icon path={menuOpen ? ICON_PATHS.close : ICON_PATHS.menu} className="h-6 w-6" />
          </button>
        </div>
      </div>

      {menuOpen && (
        <div className="border-t border-rose-200 bg-white px-4 py-4 sm:hidden">
          <SearchForm onSubmit={handleSearch} />

          <nav className="mt-4 flex flex-col gap-3">
            <NavLink to="/" end onClick={() => setMenuOpen(false)} className={navLinkClass}>
              Home
            </NavLink>
            <NavLink to="/products" onClick={() => setMenuOpen(false)} className={navLinkClass}>
              Shop
            </NavLink>

            {user ? (
              <>
                {user.role === "ADMIN" && (
                  <Link to="/admin" onClick={() => setMenuOpen(false)} className="text-sm font-medium text-neutral-600 hover:text-rose-600">
                    Admin
                  </Link>
                )}
                {user.role === "CUSTOMER" && (
                  <>
                    <Link to="/orders" onClick={() => setMenuOpen(false)} className="text-sm font-medium text-neutral-600 hover:text-rose-600">
                      Orders
                    </Link>
                    <Link to="/account" onClick={() => setMenuOpen(false)} className="text-sm font-medium text-neutral-600 hover:text-rose-600">
                      My account
                    </Link>
                  </>
                )}
                <button onClick={handleLogout} className="text-left text-sm font-medium text-neutral-600 hover:text-rose-600">
                  Logout
                </button>
              </>
            ) : (
              <Link to="/login" onClick={() => setMenuOpen(false)} className="text-sm font-medium text-neutral-600 hover:text-rose-600">
                Login
              </Link>
            )}
          </nav>
        </div>
      )}
    </header>
  );
}
