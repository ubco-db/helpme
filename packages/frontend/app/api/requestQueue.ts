/**
 * A small global request scheduler for the browser.
 *
 * The Insights page issues one request per chart, so opening a dashboard can
 * fire dozens of requests at once and trip the server's per-IP throttle (429).
 * Routing every API call through this queue keeps request starts under that
 * limit and avoids overwhelming the backend when a user clicks through pages
 * quickly. It is intentionally dependency-free and per browser tab.
 */
export class RequestQueue {
  private active = 0;
  private readonly waiting: (() => void)[] = [];
  private lastStart = 0;
  private pumpTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    /** Maximum requests in flight at once. */
    private readonly maxConcurrent = 6,
    /** Minimum time between request starts, in milliseconds. */
    private readonly minIntervalMs = 50,
  ) {}

  schedule<T>(task: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      this.waiting.push(() => {
        // `active` was already incremented by `pump` so another task cannot
        // start in the same tick.
        task()
          .then(resolve, reject)
          .finally(() => {
            this.active -= 1;
            this.pump();
          });
      });
      this.pump();
    });
  }

  private pump(): void {
    if (this.pumpTimer != undefined || this.waiting.length === 0) {
      return;
    }
    if (this.active >= this.maxConcurrent) {
      return;
    }
    const wait = Math.max(0, this.lastStart + this.minIntervalMs - Date.now());
    if (wait > 0) {
      this.pumpTimer = setTimeout(() => {
        this.pumpTimer = undefined;
        this.pump();
      }, wait);
      return;
    }
    const start = this.waiting.shift();
    if (!start) {
      return;
    }
    this.active += 1;
    this.lastStart = Date.now();
    start();
    // Fill any remaining concurrency slots.
    this.pump();
  }
}

/** One queue for the whole tab, shared by every APIClient method. */
export const apiRequestQueue = new RequestQueue();
