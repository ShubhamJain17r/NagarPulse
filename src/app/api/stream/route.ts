import { requireOperator } from '@/lib/auth';
import { subscribeSse, SseEvent } from '@/lib/sse-bus';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;
const HEARTBEAT_INTERVAL_MS = 8_000;
const MAX_STREAM_LIFETIME_MS = 18_000;

function encodeSseFrame(eventName: string, data: unknown): Uint8Array {
  const encoder = new TextEncoder();
  return encoder.encode(`event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`);
}

export async function GET(request: Request): Promise<Response> {
  const auth = requireOperator(request);
  if (!auth.ok) {
    return auth.response;
  }

  let cleanup = (): void => undefined;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;
      let heartbeatTimer: ReturnType<typeof setInterval> | undefined;
      let maxLifetimeTimer: ReturnType<typeof setTimeout> | undefined;
      let unsubscribe: (() => void) | undefined;

      cleanup = () => {
        if (closed) return;
        closed = true;
        if (heartbeatTimer !== undefined) {
          clearInterval(heartbeatTimer);
          heartbeatTimer = undefined;
        }
        if (maxLifetimeTimer !== undefined) {
          clearTimeout(maxLifetimeTimer);
          maxLifetimeTimer = undefined;
        }
        if (unsubscribe) {
          unsubscribe();
          unsubscribe = undefined;
        }
        request.signal.removeEventListener('abort', cleanup);
        try {
          controller.close();
        } catch {
          // Stream may already be closed
        }
      };

      request.signal.addEventListener('abort', cleanup, { once: true });

      const safeEnqueue = (chunk: Uint8Array): void => {
        if (closed) return;
        try {
          controller.enqueue(chunk);
        } catch {
          cleanup();
        }
      };

      const encoder = new TextEncoder();
      safeEnqueue(
        encoder.encode(
          `retry: 5000\n\nevent: connected\ndata: ${JSON.stringify({
            operatorId: auth.operator.id,
            role: auth.operator.role,
            timestamp: new Date().toISOString(),
          })}\n\n`
        )
      );

      unsubscribe = subscribeSse((event: SseEvent) => {
        safeEnqueue(encodeSseFrame(event.type, event));
      });

      heartbeatTimer = setInterval(() => {
        safeEnqueue(
          encodeSseFrame('heartbeat', {
            timestamp: new Date().toISOString(),
          })
        );
      }, HEARTBEAT_INTERVAL_MS);

      // Gracefully notify client and rotate before serverless HTTP/2 idle/max-duration kills cause ERR_HTTP2_PING_FAILED
      maxLifetimeTimer = setTimeout(() => {
        safeEnqueue(
          encodeSseFrame('rotate', {
            timestamp: new Date().toISOString(),
            retryMs: 1000,
          })
        );
        cleanup();
      }, MAX_STREAM_LIFETIME_MS);

      // Handle already-aborted requests cleanly
      if (request.signal.aborted) {
        cleanup();
      }
    },
    cancel() {
      cleanup();
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}
