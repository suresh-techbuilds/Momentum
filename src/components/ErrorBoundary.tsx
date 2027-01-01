import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'Unexpected rendering error.' };
  }

  componentDidCatch(error: Error): void {
    console.error('MOMENTUM ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div style={{ padding: 24, maxWidth: 520, margin: '64px auto' }}>
          <div className="surface-card">
            <div className="row-gap">
              <AlertTriangle size={20} color="var(--accent-danger)" />
              <h2>Something went wrong</h2>
            </div>
            <p className="text-secondary text-sm">{this.state.message}</p>
            <div>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => window.location.reload()}
              >
                <RotateCcw size={15} /> Reload MOMENTUM
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
