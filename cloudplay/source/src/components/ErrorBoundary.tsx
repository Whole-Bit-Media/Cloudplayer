import React from 'react';

interface ErrorBoundaryProps {
  label?: string;
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return {
      hasError: true,
      message: error instanceof Error ? error.message : 'Unexpected interface error',
    };
  }

  override componentDidCatch(error: unknown) {
    try {
      window.dispatchEvent(new Event('fazer:flush-queue-state'));
    } catch {
      // Ignore event dispatch errors during recovery
    }
    console.error(`[${this.props.label || 'Workspace'}] recovered from error:`, error);
  }

  private handleSafeReset = () => {
    try {
      const raw = localStorage.getItem('cloudplay_v04_settings');
      const parsed = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
      parsed.visualizerId = '2d-spectrum';
      localStorage.setItem('cloudplay_v04_settings', JSON.stringify(parsed));
    } catch {
      // Ignore storage errors
    }
    this.setState({ hasError: false, message: '' });
  };

  override render() {
    if (this.state.hasError) {
      return (
        <div className="h-full w-full flex-1 min-h-0 flex items-center justify-center p-8 bg-[#0B0C0E] text-center">
          <div className="max-w-md rounded-xl bg-[#111318] border border-white/10 p-6 space-y-3">
            <h2 className="text-sm font-display font-semibold text-[#F3F4F6]">
              {this.props.label || 'Panel'} paused to prevent a crash
            </h2>
            <p className="text-xs text-[#9CA3AF] leading-relaxed break-words">
              {this.state.message}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => this.setState({ hasError: false, message: '' })}
                className="px-4 py-1.5 rounded-lg text-xs font-semibold bg-[#E08E45] text-[#0B0C0E] hover:bg-[#EB9F59]"
              >
                Reload Panel
              </button>
              <button
                type="button"
                onClick={this.handleSafeReset}
                className="px-3.5 py-1.5 rounded-lg text-xs font-medium bg-[#181B22] border border-white/10 text-[#D1D5DB] hover:text-white"
              >
                Safe 2D Mode
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
