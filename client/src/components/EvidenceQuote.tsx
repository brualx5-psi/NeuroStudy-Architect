import React from 'react';
import type { SourceEvidence } from '../types';

export function EvidenceQuote({ evidence }: { evidence?: SourceEvidence }) {
  if (!evidence) return null;
  return (
    <figure className="my-2 min-w-0 rounded border-l-2 border-teal-700 bg-teal-50 px-3 py-2 text-sm text-teal-950 [overflow-wrap:anywhere]">
      <blockquote>“{evidence.quote}”</blockquote>
      <figcaption className="mt-1 font-semibold">{evidence.source}{evidence.locator ? ` · ${evidence.locator}` : ' · trecho da fonte'}</figcaption>
    </figure>
  );
}
