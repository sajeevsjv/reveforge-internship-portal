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

// Desktop rail: the contents keep their full width and the sidebar just clips them, so nothing
// squeezes or re-wraps while it animates. Labels and the word mark fade; icons never move.
const EASE = 'duration-300 ease-[cubic-bezier(0.4,0,0.2,1)]';

// Two chevrons: on hover they slide apart in the direction the click will move the sidebar.
function ToggleArrow({ collapsed }) {
  return (
    <svg className={`h-[18px] w-[18px] transition-transform ${EASE} ${collapsed ? 'rotate-180' : ''}`} fill="none" stroke="currentColor"
      strokeWidth="2" viewBox="0 0 24 24" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M13 17l-5-5 5-5" className="transition-transform duration-300 ease-out group-hover/arrow:-translate-x-[3px]" />
      <path d="M19 17l-5-5 5-5" className="opacity-50 transition-all duration-300 ease-out group-hover/arrow:-translate-x-[1px] group-hover/arrow:opacity-100" />
    </svg>
  );
}

// open: the mobile drawer is showing (menu items glide in one after another).
function Sidebar({ isAdmin, user, logout, onClose, onToggle, open = true, rail = false, collapsed = false }) {
  const [tip, setTip] = useState(null); // tooltip for the collapsed rail: { label, top }
  const rootRef = useRef(null);
  const showTip = (e, label) => {
    if (!collapsed) return;
    const r = e.currentTarget.getBoundingClientRect();
    setTip({ label, top: r.top - rootRef.current.getBoundingClientRect().top + r.height / 2 });
  };
  useEffect(() => { if (!collapsed) setTip(null); }, [collapsed]);

  // Account menu at the bottom: opens above the user (expanded) or beside the avatar (collapsed).
  const [menu, setMenu] = useState(false);
  const location = useLocation();
  useEffect(() => setMenu(false), [location.pathname, collapsed]);
  useEffect(() => {
    if (!menu) return undefined;
    // Both the user button and the menu are marked data-user-area: a press on either keeps the menu open.
    const onDown = (e) => { if (!e.target.closest?.('[data-user-area]')) setMenu(false); };
    const onKey = (e) => { if (e.key === 'Escape') setMenu(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [menu]);
  const fade = `transition-opacity ${EASE} ${collapsed ? 'opacity-0' : 'opacity-100 delay-75'}`;

  return (
    <div ref={rootRef} className="relative h-full">
      <div className={rail ? 'h-full overflow-hidden' : 'h-full'}>
      <div className={`flex h-full flex-col ${rail ? 'w-64' : ''}`}>
        <div className="group/head relative flex h-16 shrink-0 items-center justify-between px-5">
          <NavLink to="/" className="relative block" aria-label="Reveforge home" tabIndex={collapsed ? -1 : undefined}>
            <img src="/brand/reveforge-logo.png" alt="Reveforge" className={`h-9 w-auto max-w-none ${rail ? fade : ''}`} />
            {rail && (
              <img src="/brand/reveforge-mark.png" alt="" aria-hidden="true"
                className={`absolute left-[-2px] top-0 h-9 w-9 object-contain transition-opacity ${EASE} ${collapsed ? 'opacity-100 delay-75 group-hover/head:opacity-0' : 'opacity-0'}`} />
            )}
          </NavLink>
          {/* One arrow that travels with the edge: beside the logo when open, over the mark when collapsed
              (the mark turns into the arrow on hover). */}
          {onToggle && (
            <button
              onClick={onToggle}
              className={`group/arrow absolute left-[18px] top-[14px] flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 transition-[transform,opacity,color,background-color] ${EASE} hover:bg-violet-50 hover:text-violet-700 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-300 ${
                collapsed ? 'translate-x-0 opacity-0 group-hover/head:opacity-100' : 'translate-x-[188px] opacity-100'
              }`}
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              aria-expanded={!collapsed}
              title={collapsed ? 'Expand sidebar (Ctrl+B)' : 'Collapse sidebar (Ctrl+B)'}
            >
              <ToggleArrow collapsed={collapsed} />
            </button>
          )}
          {onClose && (
            <button className="rounded-lg p-2 text-slate-500 transition hover:rotate-90 hover:bg-slate-100 hover:text-ink" onClick={onClose} aria-label="Close menu">
              <Icon d="M6 6l12 12M18 6L6 18" />
            </button>
          )}
        </div>

        <nav className={`flex-1 space-y-1 px-3 py-2 ${collapsed ? 'overflow-hidden' : 'overflow-y-auto'}`}>
          {NAV.filter((n) => !n.admin || isAdmin).map((n, idx) => (
            <NavLink
              style={rail ? undefined : { transitionDelay: open ? `${60 + idx * 25}ms` : '0ms' }}
              key={n.to}
              to={n.to}
              end={n.end}
              aria-label={collapsed ? n.label : undefined}
              onMouseEnter={(e) => showTip(e, n.label)}
              onMouseLeave={() => setTip(null)}
              onFocus={(e) => showTip(e, n.label)}
              onBlur={() => setTip(null)}
              className={({ isActive }) =>
                `group relative flex items-center gap-3 overflow-hidden rounded-lg py-2.5 pl-[14px] pr-3 text-sm font-medium ${
                  rail
                    ? `transition-[max-width,background-color,color] ${EASE} ${collapsed ? 'max-w-12' : 'max-w-full'}`
                    : `transition-[transform,opacity,background-color,color] duration-300 ease-out ${open ? 'translate-x-0 opacity-100' : '-translate-x-3 opacity-0'}`
                } ${isActive ? 'bg-violet-50 text-violet-700' : 'text-slate-600 hover:bg-slate-50 hover:text-ink'}`
              }
            >
              {({ isActive }) => (
                <>
                  {isActive && <span className="bg-brand-gradient absolute inset-y-1.5 left-0 w-1 rounded-r-full" />}
                  <Icon d={n.icon} className={`h-5 w-5 shrink-0 ${isActive ? 'text-violet-600' : 'text-slate-400 group-hover:text-slate-600'}`} />
                  <span className={`whitespace-nowrap ${rail ? fade : ''}`}>{n.label}</span>
                </>
              )}
            </NavLink>
          ))}
        </nav>

        {user && (
          <div className="shrink-0 border-t border-slate-100 p-3" data-user-area>
            <button
              onClick={() => { setTip(null); setMenu((m) => !m); }}
              onMouseEnter={(e) => !menu && showTip(e, user.name)}
              onMouseLeave={() => setTip(null)}
              className={`group flex w-full items-center gap-3 overflow-hidden rounded-xl py-2 pl-2 pr-2.5 text-left transition-[max-width,background-color] ${EASE} hover:bg-slate-50 ${
                menu ? 'bg-slate-50' : ''
              } ${rail && collapsed ? 'max-w-12' : 'max-w-full'}`}
              aria-haspopup="menu"
              aria-expanded={menu}
              aria-label={`Account: ${user.name}`}
            >
              <span className="bg-brand-gradient flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-semibold text-white shadow-sm">
                {user.name?.[0]?.toUpperCase()}
              </span>
              <span className={`min-w-0 flex-1 leading-tight ${rail ? fade : ''}`}>
                <span className="block truncate text-sm font-semibold text-ink">{user.name}</span>
                <span className="block truncate text-xs capitalize text-slate-500">{user.role}</span>
              </span>
              <Icon d="M8 15l4 4 4-4M8 9l4-4 4 4" className={`h-4 w-4 shrink-0 text-slate-400 group-hover:text-slate-600 ${rail ? fade : ''}`} />
            </button>
          </div>
        )}
      </div>
      </div>

      {menu && user && (
        <div
          role="menu"
          data-user-area
          className={`absolute z-50 w-60 origin-bottom-left animate-[menu-in_140ms_ease-out] overflow-hidden rounded-xl border border-slate-200 bg-white py-1 shadow-xl shadow-slate-900/10 ${
            collapsed ? 'bottom-3 left-full ml-3' : 'bottom-[76px] left-3 right-3 w-auto'
          }`}
        >
          <div className="border-b border-slate-100 px-4 py-3">
            <div className="truncate text-sm font-semibold text-ink">{user.name}</div>
            <div className="truncate text-xs text-slate-500">{user.email}</div>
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

      {/* Outside the clipped area so it can show beside the rail. */}
      {collapsed && tip && (
        <span className="pointer-events-none absolute left-full z-50 ml-3 -translate-y-1/2 whitespace-nowrap rounded-md bg-ink px-2.5 py-1.5 text-xs font-medium text-white shadow-lg" style={{ top: tip.top }} role="tooltip">
          {tip.label}
        </span>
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
    if (!menuOpen) return () => { document.body.style.overflow = ''; };
    const onKey = (e) => { if (e.key === 'Escape') setMenuOpen(false); };
    document.addEventListener('keydown', onKey);
    return () => { document.body.style.overflow = ''; document.removeEventListener('keydown', onKey); };
  }, [menuOpen]);

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Desktop sidebar */}
      <aside className={`fixed inset-y-0 left-0 z-40 hidden border-r border-slate-200 bg-white transition-[width] ${EASE} will-change-[width] md:block ${collapsed ? 'w-[72px]' : 'w-64'}`}>
        <Sidebar isAdmin={isAdmin} user={user} logout={logout} rail collapsed={collapsed} onToggle={toggleSidebar} />
      </aside>

      {/* Phones only: menu button + logo (on larger screens the sidebar holds everything, user included) */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-slate-200 bg-white/90 px-4 backdrop-blur md:hidden">
        <div className="flex items-center gap-2">
          <button className="-ml-2 rounded-lg p-2 text-slate-600 hover:bg-slate-100" onClick={() => setMenuOpen(true)} aria-label="Open menu">
            <Icon d="M4 6h16M4 12h16M4 18h16" />
          </button>
          <NavLink to="/" className="flex items-center">
            <img src="/brand/reveforge-logo.png" alt="Reveforge" className="h-7 w-auto" />
          </NavLink>
        </div>
        <button onClick={() => setMenuOpen(true)} aria-label={`Account: ${user?.name}`}
          className="bg-brand-gradient flex h-8 w-8 items-center justify-center rounded-full text-sm font-semibold text-white">
          {user?.name?.[0]?.toUpperCase()}
        </button>
      </header>
      <div className={`fixed inset-0 z-40 md:hidden ${menuOpen ? '' : 'pointer-events-none'}`} aria-hidden={!menuOpen}>
        <div className={`absolute inset-0 bg-ink/40 backdrop-blur-[2px] transition-opacity duration-300 ease-out ${menuOpen ? 'opacity-100' : 'opacity-0'}`} onClick={() => setMenuOpen(false)} />
        <aside
          className={`absolute inset-y-0 left-0 w-72 max-w-[85vw] rounded-r-2xl bg-white shadow-2xl will-change-transform transition-transform ${
            menuOpen ? 'translate-x-0 duration-[350ms] ease-[cubic-bezier(0.22,1,0.36,1)]' : '-translate-x-full duration-[250ms] ease-[cubic-bezier(0.4,0,1,1)]'
          }`}
        >
          <Sidebar isAdmin={isAdmin} user={user} logout={logout} open={menuOpen} onClose={() => setMenuOpen(false)} />
        </aside>
      </div>

      {/* min-w-0 keeps wide tables scrolling inside their card instead of stretching the whole page */}
      <main className={`min-w-0 px-4 py-5 sm:px-6 lg:px-8 lg:py-8 ${offset}`}>
        <div className="mx-auto max-w-[1400px]">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
