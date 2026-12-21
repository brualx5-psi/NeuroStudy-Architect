import React from 'react';
import { SUPPORT_EMAIL } from '../config/product';

export function ActionError({ message, onRetry, onDismiss, dismissLabel = 'Fechar aviso' }: {
  message: string;
  onRetry?: () => void;
  onDismiss?: () => void;
  dismissLabel?: string;
}) {
  return (
    <div role="alert" className="mx-auto mb-5 max-w-4xl rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-950">
      <p className="font-medium">{message}</p>
      <div className="mt-1 flex flex-wrap gap-x-4">
        {onRetry && <button type="button" className="min-h-11 font-semibold underline" onClick={onRetry}>Tentar novamente</button>}
        <a className="inline-flex min-h-11 items-center font-semibold underline" href={`mailto:${SUPPORT_EMAIL}`}>Falar com o suporte</a>
        {onDismiss && <button type="button" className="min-h-11 font-medium" onClick={onDismiss}>{dismissLabel}</button>}
      </div>
    </div>
  );
}
