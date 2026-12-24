const subscriptionDelayMs = 100;

export function createCatalogRefresh<T>(
  load: () => Promise<T>,
  onData: (data: T) => void,
  onError: (error: unknown) => void,
) {
  let inFlight: Promise<void> | null = null;
  let scheduled: ReturnType<typeof setTimeout> | undefined;
  let queued = false;
  let disposed = false;

  async function drain() {
    try {
      do {
        queued = false;
        try {
          const data = await Promise.resolve().then(load);
          if (!disposed && !queued && scheduled === undefined) onData(data);
        } catch (error) {
          if (!disposed && !queued && scheduled === undefined) onError(error);
        }
      } while (queued && !disposed);
    } finally {
      inFlight = null;
    }
  }

  function refresh() {
    if (disposed) return Promise.resolve();
    clearTimeout(scheduled);
    scheduled = undefined;
    queued = true;
    inFlight ??= drain();
    return inFlight;
  }

  function schedule() {
    if (disposed || queued || scheduled !== undefined) return;
    scheduled = setTimeout(() => {
      scheduled = undefined;
      void refresh();
    }, subscriptionDelayMs);
  }

  return {
    refresh,
    schedule,
    dispose() {
      disposed = true;
      clearTimeout(scheduled);
      scheduled = undefined;
    },
  };
}
