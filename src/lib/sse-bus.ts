export type SseEventType =
  | 'incident_created'
  | 'incident_verified'
  | 'incident_resolved'
  | 'dispatch_optimized'
  | 'dispatch_reset'
  | 'heartbeat';

export interface SseEvent {
  type: SseEventType;
  payload: Record<string, unknown>;
  timestamp: string;
}

export type SseListener = (event: SseEvent) => void;

declare global {
  var __nagarpulseSseSubscribers: Set<SseListener> | undefined;
}

function getSubscriberSet(): Set<SseListener> {
  if (!globalThis.__nagarpulseSseSubscribers) {
    globalThis.__nagarpulseSseSubscribers = new Set<SseListener>();
  }
  return globalThis.__nagarpulseSseSubscribers;
}

export function subscribeSse(listener: SseListener): () => void {
  const subscribers = getSubscriberSet();
  subscribers.add(listener);
  return () => {
    subscribers.delete(listener);
  };
}

export function publishSseEvent(
  type: SseEventType,
  payload: Record<string, unknown> = {}
): void {
  const subscribers = getSubscriberSet();
  if (subscribers.size === 0) return;

  const event: SseEvent = {
    type,
    payload,
    timestamp: new Date().toISOString(),
  };

  for (const listener of Array.from(subscribers)) {
    try {
      listener(event);
    } catch {
      subscribers.delete(listener);
    }
  }
}

export function getSseSubscriberCount(): number {
  return getSubscriberSet().size;
}
