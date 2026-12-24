import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AppMessageBar } from './AppMessageBar.tsx';

/**
 * Keeps one failing part of a page (a side panel, a suggestion card) from taking the whole page, and the answers typed in it,
 * with it (F18). The part is replaced by one plain sentence; the rest of the page keeps working.
 */
export class AppSectionBoundary extends Component<{ children: ReactNode; what: string }, { failed: boolean }> {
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
      <AppMessageBar intent="warning" title={`${this.props.what} could not be shown.`}>
        Your answers are not affected. Reload the page to try again.
      </AppMessageBar>
    );
  }
}
