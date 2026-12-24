import { Component, type ErrorInfo, type ReactNode } from 'react';

/**
 * The last safety net (W17): if something fails outside any page (the providers, the frame), the person gets words and a way
 * back instead of a blank screen. It sits outside the theme, so it is plain markup with no styling of its own.
 */
export class AppErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  override componentDidCatch(error: unknown, info: ErrorInfo): void {
    console.error(error, info.componentStack);
  }

  override render(): ReactNode {
    if (!this.state.failed) return this.props.children;
    return (
      <main role="alert">
        <h1>Something went wrong.</h1>
        <p>Everything that was already saved is safe. Words you typed in the last few moments may not be.</p>
        <p>
          <a href="/">Back to the start page</a>
        </p>
        <button type="button" onClick={() => window.location.reload()}>
          Reload this page
        </button>
      </main>
    );
  }
}
