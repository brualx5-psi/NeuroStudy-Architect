import React from 'react';
import { ActionError } from './components/ActionError';

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('[app]', error, info);
  }

  render() {
    if (this.state.failed) {
      return (
        <main className="mx-auto max-w-lg space-y-4 p-6">
          <h1 className="text-2xl font-bold">Não foi possível abrir esta tela</h1>
          <ActionError message="Recarregue a página. Se o erro continuar, fale com o suporte." onRetry={() => window.location.reload()} />
        </main>
      );
    }
    return this.props.children;
  }
}
