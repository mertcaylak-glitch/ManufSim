import { Component, type ReactNode } from 'react';
import { tr } from '../i18n';

interface Props {
  /** When one of these changes, the content gets another chance. */
  resetKeys: readonly unknown[];
  onError?: () => void;
  /** Shown instead of the content. */
  fallback: (error: Error, retry: () => void) => ReactNode;
  children: ReactNode;
}

/** A part of the program that could not be loaded: the page is older than the files on the server, or there is no connection. */
const notLoaded = (e: Error) => /dynamically imported module|module script|Failed to fetch|preload/i.test(e.message);

/** An error while drawing stays inside: the rest of the page keeps working (without this, React removes everything). */
export class ErrorBoundary extends Component<Props, { error?: Error }> {
  state: { error?: Error } = {};

  static getDerivedStateFromError(e: unknown) {
    return { error: e instanceof Error ? e : new Error(String(e)) };
  }

  componentDidCatch() {
    this.props.onError?.();
  }

  componentDidUpdate(before: Props) {
    const now = this.props.resetKeys;
    if (this.state.error && (now.length !== before.resetKeys.length || now.some((k, i) => !Object.is(k, before.resetKeys[i])))) this.setState({ error: undefined });
  }

  retry = () => {
    // a file that failed to load is not asked for again before the page is loaded again; the inputs are saved
    if (this.state.error && notLoaded(this.state.error)) window.location.reload();
    else this.setState({ error: undefined });
  };

  render() {
    const { error } = this.state;
    return error ? this.props.fallback(error, this.retry) : this.props.children;
  }
}

/** Message in place of what failed; `children`: its buttons. */
export function Failed({ error, title, text, children }: { error: Error; title: string; text: string; children: ReactNode }) {
  const missing = notLoaded(error);
  return (
    <div className="view-empty failed" role="alert">
      <p className="failed-title">{missing ? tr('A part of the program could not be loaded.') : title}</p>
      <p>{missing ? tr('Check the connection. Trying again loads the page again; the inputs are kept.') : text}</p>
      <div className="failed-actions">{children}</div>
      <p className="failed-why">{error.message}</p>
    </div>
  );
}
