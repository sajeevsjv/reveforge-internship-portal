import { Component } from 'react';

/** Shows a friendly message instead of a blank white page if a screen crashes. */
export default class ErrorBoundary extends Component {
  state = { error: null };

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error('Screen crashed:', error, info?.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
        <div className="card max-w-md p-8 text-center">
          <h1 className="text-lg font-semibold text-slate-900">Something went wrong</h1>
          <p className="mt-2 text-sm text-slate-500">This screen hit an unexpected error. Reload to continue; your saved data is safe.</p>
          <div className="mt-5 flex justify-center gap-2">
            <button className="btn-primary" onClick={() => window.location.reload()}>Reload page</button>
            <button className="btn-secondary" onClick={() => window.location.assign('/')}>Go to dashboard</button>
          </div>
        </div>
      </div>
    );
  }
}
