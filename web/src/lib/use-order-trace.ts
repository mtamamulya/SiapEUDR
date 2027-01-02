"use client";

import { useEffect, useRef, useState } from "react";
import { ApiError } from "@/lib/types";
import { fetchTraceAfter } from "@/lib/api/team";
import {
  mergeTraceEvents,
  shouldPollEvents,
  type TraceEvent,
} from "@/lib/trace";

interface PolledTrace {
  orderId: string;
  events: TraceEvent[];
  error: string;
}

export function useOrderTrace(
  orderId: string,
  orderStatus: string | null | undefined,
  runStage: string | null | undefined,
  initialEvents: TraceEvent[],
  enabled: boolean
) {
  const [polled, setPolled] = useState<PolledTrace | null>(null);
  const lastSeq = useRef(0);
  const polling = enabled && Boolean(orderId) && shouldPollEvents(orderStatus, runStage);
  const events = polled?.orderId === orderId ? polled.events : initialEvents;
  const error = polled?.orderId === orderId ? polled.error : "";

  useEffect(() => {
    lastSeq.current = events.length ? events[events.length - 1].seq : 0;
  }, [events]);

  useEffect(() => {
    if (!polling || !orderId) return;
    let disposed = false;
    let inFlight = false;
    let stoppedByError = false;
    let controller: AbortController | null = null;

    async function tick() {
      if (disposed || inFlight || stoppedByError || document.hidden) return;
      inFlight = true;
      controller = new AbortController();
      try {
        const incoming = await fetchTraceAfter(orderId, lastSeq.current, controller.signal);
        if (disposed || !incoming.length) return;
        setPolled((previous) => {
          const base = previous?.orderId === orderId ? previous.events : initialEvents;
          const merged = mergeTraceEvents(base, incoming);
          lastSeq.current = merged.length ? merged[merged.length - 1].seq : 0;
          return { orderId, events: merged, error: "" };
        });
      } catch (caught) {
        if (disposed || (caught instanceof DOMException && caught.name === "AbortError")) return;
        stoppedByError = true;
        setPolled((previous) => ({
          orderId,
          events: previous?.orderId === orderId ? previous.events : initialEvents,
          error:
            caught instanceof ApiError
              ? `Pembaruan otomatis dijeda (${caught.status}): ${caught.message}`
              : "Pembaruan otomatis dijeda karena koneksi terputus.",
        }));
      } finally {
        inFlight = false;
        controller = null;
      }
    }

    const timer = window.setInterval(() => void tick(), 2000);
    const onVisibility = () => {
      if (!document.hidden) void tick();
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      disposed = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
      controller?.abort();
    };
  }, [polling, orderId, initialEvents]);

  return { events, error, polling };
}
