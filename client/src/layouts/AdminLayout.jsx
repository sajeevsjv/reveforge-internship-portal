import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

const NAV = [
  { to: '/', label: 'Dashboard', icon: 'M3 12l9-9 9 9M5 10v10h5v-6h4v6h5V10', end: true },
  { to: '/students', label: 'Students', icon: 'M17 20h5v-2a4 4 0 00-5-3.87M9 20H2v-2a4 4 0 015-3.87m6-4.13a4 4 0 11-8 0 4 4 0 018 0zm6 2a3 3 0 11-6 0 3 3 0 016 0z' },
  { to: '/days', label: 'Internship Days', icon: 'M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z' },
  { to: '/reports', label: 'Reports', icon: 'M9 17v-2m3 2v-4m3 4v-6m2 10H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z' },
  { to: '/colleges', label: 'Colleges', icon: 'M12 3L2 8l10 5 10-5-10-5zm-6 7.5V16c0 1.66 2.69 3 6 3s6-1.34 6-3v-5.5' },
  { to: '/users', label: 'Users', icon: 'M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z', admin: true },
  { to: '/import', label: 'Import Students', icon: 'M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2M12 4v12m0-12l-4 4m4-4l4 4', admin: true },
];

const Icon = ({ d, className = 'h-5 w-5' }) => (
  <svg className={className} fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24" strokeLinecap="round" strokeLinejoin="round">
    <path d={d} />
  </svg>
);

function Sidebar({ isAdmin, onClose, collapsed = false, onToggle }) {
  return (
    <div className="flex h-full flex-col">
      <div className={`flex h-16 shrink-0 items-center ${collapsed ? 'justify-center px-2' : 'justify-between px-5'}`}>
        <NavLink to="/" className="block" aria-label="Reveforge home">
          {collapsed
            ? <img src="/brand/reveforge-mark.png" alt="Reveforge" className="h-9 w-9 object-contain" />
            : <img src="/brand/reveforge-logo.png" alt="Reveforge" className="h-9 w-auto" />}
        </NavLink>
        {onClose && (
          <button className="rounded-lg p-2 text-slate-500 hover:bg-slate-100" onClick={onClose} aria-label="Close menu">
            <Icon d="M6 6l12 12M18 6L6 18" />
          </button>
        )}
      </div>

      {/* Collapsed: icons only, the label shows as a tooltip on hover or keyboard focus. */}
      <nav className={`flex-1 space-y-1 py-2 ${collapsed ? 'px-2' : 'overflow-y-auto px-3'}`}>
        {NAV.filter((n) => !n.admin || isAdmin).map((n) => (
          <NavLink
            key={n.to}
            to={n.to}
            end={n.end}
            aria-label={collapsed ? n.label : undefined}
            className={({ isActive }) =>
              `group relative flex items-center rounded-lg py-2.5 text-sm font-medium transition ${
                collapsed ? 'justify-center px-0' : 'gap-3 px-3'
              } ${isActive ? 'bg-violet-50 text-violet-700' : 'text-slate-600 hover:bg-slate-50 hover:text-ink'}`
            }
          >
            {({ isActive }) => (
              <>
                {isActive && <span className="bg-brand-gradient absolute inset-y-1.5 left-0 w-1 rounded-r-full" />}
                <Icon d={n.icon} className={`h-5 w-5 shrink-0 ${isActive ? 'text-violet-600' : 'text-slate-400 group-hover:text-slate-600'}`} />
                {collapsed ? (
                  <span className="pointer-events-none absolute left-full top-1/2 z-50 ml-3 -translate-y-1/2 -translate-x-1 whitespace-nowrap rounded-md bg-ink px-2.5 py-1.5 text-xs font-medium text-white opacity-0 shadow-lg transition group-hover:translate-x-0 group-hover:opacity-100 group-focus-visible:translate-x-0 group-focus-visible:opacity-100">
                    {n.label}
                  </span>
                ) : (
                  <span className="truncate">{n.label}</span>
                )}
              </>
            )}
          </NavLink>
        ))}
      </nav>

      {onToggle && (
        <div className={`shrink-0 border-t border-slate-100 p-3 ${collapsed ? 'flex justify-center' : ''}`}>
          <button
            onClick={onToggle}
            className={`group relative flex items-center rounded-lg py-2 text-sm font-medium text-slate-500 transition hover:bg-slate-100 hover:text-ink ${collapsed ? 'justify-center px-2.5' : 'w-full gap-3 px-3'}`}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-expanded={!collapsed}
            title={collapsed ? 'Expand sidebar (Ctrl+B)' : 'Collapse sidebar (Ctrl+B)'}
          >
            <Icon d="M11 17l-5-5 5-5M18 17l-5-5 5-5" className={`h-5 w-5 shrink-0 transition-transform duration-300 ${collapsed ? 'rotate-180' : ''}`} />
            {!collapsed && <span>Collapse</span>}
          </button>
        </div>
      )}
    </div>
  );
}

const SIDEBAR_KEY = 'ip_sidebar';
// No saved choice yet: start collapsed on tablets and small laptops (narrower than 1280px).
const initialCollapsed = () => {
  try {
    const saved = localStorage.getItem(SIDEBAR_KEY);
    if (saved) return saved === 'collapsed';
  } catch { /* storage blocked: fall back to screen width */ }
  return typeof window !== 'undefined' && window.innerWidth < 1280;
};

/** Avatar button in the top bar with the signed-in user, My account and Sign out. */
function UserMenu({ user, logout }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const location = useLocation();

  useEffect(() => setOpen(false), [location.pathname]);
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div className="relative" ref={ref}>
      <button
        className="flex items-center gap-2.5 rounded-full py-1 pl-1 pr-2 transition hover:bg-slate-100 sm:pr-3"
        onClick={() => setOpen(!open)}
        aria-haspopup="menu"
        aria-expanded={open}
      >
        <span className="bg-brand-gradient flex h-8 w-8 items-center justify-center rounded-full text-sm font-semibold text-white">
          {user?.name?.[0]?.toUpperCase()}
        </span>
        <span className="hidden text-left leading-tight sm:block">
          <span className="block max-w-[160px] truncate text-sm font-semibold text-ink">{user?.name}</span>
          <span className="block text-xs capitalize text-slate-500">{user?.role}</span>
        </span>
        <Icon d="M6 9l6 6 6-6" className={`h-4 w-4 text-slate-400 transition ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 z-50 mt-2 w-56 overflow-hidden rounded-xl border border-slate-200 bg-white py-1 shadow-lg shadow-slate-900/10">
          <div className="border-b border-slate-100 px-4 py-3">
            <div className="truncate text-sm font-semibold text-ink">{user?.name}</div>
            <div className="truncate text-xs text-slate-500">{user?.email}</div>
          </div>
          <NavLink to="/account" role="menuitem" className="flex items-center gap-2.5 px-4 py-2.5 text-sm text-slate-700 hover:bg-slate-50">
            <Icon d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" className="h-4 w-4 text-slate-400" />
            My account
          </NavLink>
          <button role="menuitem" onClick={logout} className="flex w-full items-center gap-2.5 px-4 py-2.5 text-sm font-medium text-red-600 hover:bg-red-50">
            <Icon d="M15 3h4a2 2 0 012 2v14a2 2 0 01-2 2h-4M10 17l5-5-5-5M15 12H3" className="h-4 w-4" />
            Sign out
          </button>
        </div>
      )}
    </div>
  );
}

export default function AdminLayout() {
  const { user, isAdmin, logout } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(initialCollapsed);
  const location = useLocation();

  const toggleSidebar = () => setCollapsed((c) => {
    try { localStorage.setItem(SIDEBAR_KEY, c ? 'expanded' : 'collapsed'); } catch { /* not saved */ }
    return !c;
  });
  // Ctrl+B (Cmd+B on Mac) collapses / expands the sidebar, except while typing.
  useEffect(() => {
    const onKey = (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'b') return;
      if (e.target.closest?.('input, textarea, select, [contenteditable="true"]')) return;
      e.preventDefault();
      toggleSidebar();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const offset = collapsed ? 'md:ml-[72px]' : 'md:ml-64';

  // Close the mobile menu after navigating, and start the new page at the top.
  useEffect(() => {
    setMenuOpen(false);
    window.scrollTo(0, 0);
  }, [location.pathname]);

  useEffect(() => {
    document.body.style.overflow = menuOpen ? 'hidden' : '';
    return () => { document.body.style.overflow = ''; };
  }, [menuOpen]);

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Desktop sidebar */}
      <aside className={`fixed inset-y-0 left-0 z-30 hidden border-r border-slate-200 bg-white transition-[width] duration-300 ease-out md:block ${collapsed ? 'w-[72px]' : 'w-64'}`}>
        <Sidebar isAdmin={isAdmin} collapsed={collapsed} onToggle={toggleSidebar} />
      </aside>

      {/* Top bar: menu + logo on small screens, user menu on every screen */}
      <header className={`sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-slate-200 bg-white/90 px-4 backdrop-blur transition-[margin] duration-300 ease-out sm:px-6 md:justify-end lg:px-8 ${offset}`}>
        <div className="flex items-center gap-2 md:hidden">
          <button className="-ml-2 rounded-lg p-2 text-slate-600 hover:bg-slate-100" onClick={() => setMenuOpen(true)} aria-label="Open menu">
            <Icon d="M4 6h16M4 12h16M4 18h16" />
          </button>
          <NavLink to="/" className="flex items-center">
            <img src="/brand/reveforge-logo.png" alt="Reveforge" className="h-7 w-auto" />
          </NavLink>
        </div>
        <UserMenu user={user} logout={logout} />
      </header>
      <div className={`fixed inset-0 z-40 md:hidden ${menuOpen ? '' : 'pointer-events-none'}`} aria-hidden={!menuOpen}>
        <div className={`absolute inset-0 bg-ink/40 transition-opacity ${menuOpen ? 'opacity-100' : 'opacity-0'}`} onClick={() => setMenuOpen(false)} />
        <aside className={`absolute inset-y-0 left-0 w-72 max-w-[85vw] bg-white shadow-xl transition-transform duration-200 ${menuOpen ? 'translate-x-0' : '-translate-x-full'}`}>
          <Sidebar isAdmin={isAdmin} onClose={() => setMenuOpen(false)} />
        </aside>
      </div>

      {/* min-w-0 keeps wide tables scrolling inside their card instead of stretching the whole page */}
      <main className={`min-w-0 px-4 py-5 transition-[margin] duration-300 ease-out sm:px-6 lg:px-8 lg:py-8 ${offset}`}>
        <div className="mx-auto max-w-[1400px]">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
