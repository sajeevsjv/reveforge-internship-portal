import BrandLoader from './BrandLoader';

/**
 * - full: the whole screen (app start, sign-in check) shows the Reveforge draw loader.
 * - page: a whole page's content is loading: the draw loader, centred in the content area.
 * - otherwise: a small spinner for tables, tabs and other parts of a page.
 */
export default function Spinner({ full = false, page = false, label = 'Loading…' }) {
  if (full) return <div className="flex h-screen items-center justify-center"><BrandLoader label={label} /></div>;
  if (page) return <div className="flex min-h-[60vh] items-center justify-center"><BrandLoader size={64} label={label} /></div>;
  return (
    <div className="p-6">
      <div className="flex items-center gap-3 text-sm text-slate-500">
        <span className="h-5 w-5 animate-spin rounded-full border-2 border-violet-200 border-t-violet-700" />
        {label}
      </div>
    </div>
  );
}
