type PublicEvent = 'visit' | 'start_click';
const sent = new Set<PublicEvent>();

export function trackPublicEvent(event: PublicEvent) {
  const key = `neurostudy:funnel:${event}`;
  try {
    if (sessionStorage.getItem(key)) return;
  } catch { /* Storage may be disabled. */ }
  if (sent.has(event)) return;
  sent.add(event);

  // A single navigation-safe request, with no visitor ID or study content.
  void fetch(`/api/onboarding?event=${event}`, { method: 'POST', keepalive: true, credentials: 'omit' })
    .then(response => {
      if (!response.ok) return;
      try { sessionStorage.setItem(key, '1'); } catch { /* In-memory deduplication still applies. */ }
    }).catch(() => { sent.delete(event); });
}
