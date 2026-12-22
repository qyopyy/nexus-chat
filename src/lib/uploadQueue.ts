/**
 * A small, framework-free multi-file upload queue.
 *
 * - Bounded concurrency (default 3, the Drive queue uses 2–3).
 * - Per-file progress, cancel and retry; overall progress by bytes.
 * - Exactly ONE automatic retry, and only for network-style failures
 *   (offline / fetch TypeError / 5xx-ish), never for validation errors.
 * - Cancelling an in-flight upload can't abort the underlying request (the
 *   storage client has no AbortSignal), so the item is marked cancelled and
 *   its late result is reported through `onDiscarded` so the caller can
 *   remove the orphaned file.
 *
 * Pure logic only — the actual upload function is injected, which keeps the
 * queue unit-testable and reusable by both Drive surfaces.
 */

export type UploadItemState = "queued" | "uploading" | "done" | "failed" | "cancelled";

export interface UploadItem<T> {
  id: string;
  name: string;
  size: number;
  state: UploadItemState;
  /** 0..1 while uploading; 1 when done */
  progress: number;
  attempts: number;
  error: string | null;
  result: T | null;
}

export type UploadFn<T, P> = (payload: P, item: UploadItem<T>, onProgress: (p: number) => void) => Promise<T>;

export interface UploadQueueOptions<T, P> {
  concurrency?: number;
  upload: UploadFn<T, P>;
  /** classify an error as a transient network failure (eligible for the one auto-retry) */
  isNetworkError?: (err: unknown) => boolean;
  onChange?: (items: UploadItem<T>[]) => void;
  /** an upload that finished after being cancelled — caller cleans it up */
  onDiscarded?: (item: UploadItem<T>, result: T) => void;
  retryDelayMs?: number;
}

export type UploadSummary = { total: number; done: number; failed: number; cancelled: number };

const defaultIsNetworkError = (err: unknown): boolean => {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return true;
  const msg = err instanceof Error ? err.message : String(err ?? "");
  return /failed to fetch|network|net::|timeout|timed out|connection|econn|503|502|504|load failed/i.test(msg);
};

let seq = 0;

/** Fresh state read (cancel() mutates items from outside the async runner). */
const stateNow = <T>(i: UploadItem<T>): UploadItemState => i.state;

export class UploadQueue<T, P> {
  private items: UploadItem<T>[] = [];
  private payloads = new Map<string, P>();
  private running = 0;
  private started = false;
  private waiters: ((s: UploadSummary) => void)[] = [];
  private readonly concurrency: number;
  private readonly uploadFn: UploadFn<T, P>;
  private readonly isNetworkError: (err: unknown) => boolean;
  private readonly onChange?: (items: UploadItem<T>[]) => void;
  private readonly onDiscarded?: (item: UploadItem<T>, result: T) => void;
  private readonly retryDelayMs: number;

  constructor(opts: UploadQueueOptions<T, P>) {
    this.concurrency = Math.max(1, Math.min(6, opts.concurrency ?? 3));
    this.uploadFn = opts.upload;
    this.isNetworkError = opts.isNetworkError ?? defaultIsNetworkError;
    this.onChange = opts.onChange;
    this.onDiscarded = opts.onDiscarded;
    this.retryDelayMs = opts.retryDelayMs ?? 1200;
  }

  add(entries: { name: string; size: number; payload: P }[]): UploadItem<T>[] {
    const added: UploadItem<T>[] = [];
    for (const e of entries) {
      const item: UploadItem<T> = {
        id: `uq-${Date.now().toString(36)}-${++seq}`,
        name: e.name,
        size: Math.max(0, e.size),
        state: "queued",
        progress: 0,
        attempts: 0,
        error: null,
        result: null,
      };
      this.items.push(item);
      this.payloads.set(item.id, e.payload);
      added.push(item);
    }
    this.emit();
    if (this.started) this.pump();
    return added;
  }

  start() {
    this.started = true;
    this.pump();
  }

  /** Cancel a queued item outright, or mark an in-flight one cancelled (its result is discarded). */
  cancel(id: string) {
    const item = this.items.find((i) => i.id === id);
    if (!item || item.state === "done" || item.state === "cancelled") return;
    item.state = "cancelled";
    item.error = null;
    this.emit();
    this.checkDone();
  }

  /** Manual retry of a failed/cancelled item (resets its auto-retry budget). */
  retry(id: string) {
    const item = this.items.find((i) => i.id === id);
    if (!item || (item.state !== "failed" && item.state !== "cancelled")) return;
    item.state = "queued";
    item.progress = 0;
    item.error = null;
    item.attempts = 0;
    this.started = true;
    this.emit();
    this.pump();
  }

  retryAllFailed() {
    for (const i of this.items) if (i.state === "failed") this.retry(i.id);
  }

  snapshot(): UploadItem<T>[] {
    return [...this.items];
  }

  /** Byte-weighted overall progress across every item ever added. */
  overallProgress(): number {
    let total = 0;
    let done = 0;
    for (const i of this.items) {
      total += i.size;
      done += i.state === "done" ? i.size : i.state === "uploading" ? i.size * i.progress : 0;
    }
    if (total === 0) return this.items.length && this.items.every((i) => i.state === "done") ? 1 : 0;
    return Math.min(1, done / total);
  }

  summary(): UploadSummary {
    return {
      total: this.items.length,
      done: this.items.filter((i) => i.state === "done").length,
      failed: this.items.filter((i) => i.state === "failed").length,
      cancelled: this.items.filter((i) => i.state === "cancelled").length,
    };
  }

  get active(): boolean {
    return this.items.some((i) => i.state === "queued" || i.state === "uploading");
  }

  /** Resolves when nothing is queued or uploading. */
  whenSettled(): Promise<UploadSummary> {
    if (!this.active) return Promise.resolve(this.summary());
    return new Promise((res) => this.waiters.push(res));
  }

  private emit() {
    this.onChange?.(this.snapshot());
  }

  private checkDone() {
    if (this.active || this.waiters.length === 0) return;
    const s = this.summary();
    const w = this.waiters.splice(0);
    for (const res of w) res(s);
  }

  private pump() {
    while (this.running < this.concurrency) {
      const next = this.items.find((i) => i.state === "queued");
      if (!next) break;
      void this.run(next);
    }
    this.checkDone();
  }

  private async run(item: UploadItem<T>) {
    this.running++;
    item.state = "uploading";
    item.attempts++;
    item.error = null;
    this.emit();
    try {
      const result = await this.uploadFn(this.payloads.get(item.id) as P, item, (p) => {
        if (item.state !== "uploading") return;
        item.progress = Math.max(0, Math.min(1, p));
        this.emit();
      });
      this.running--;
      // cancel() may have run while the upload was in flight — read the
      // state through a call so TS doesn't narrow it to "uploading"
      if (stateNow(item) === "cancelled") {
        // finished after the user cancelled: hand the orphan to the caller
        this.onDiscarded?.(item, result);
      } else {
        item.state = "done";
        item.progress = 1;
        item.result = result;
      }
      this.emit();
      this.pump();
    } catch (err) {
      this.running--;
      if (stateNow(item) === "cancelled") {
        this.emit();
        this.pump();
        return;
      }
      // one automatic retry, network failures only
      if (item.attempts < 2 && this.isNetworkError(err)) {
        item.state = "queued";
        item.progress = 0;
        item.error = null;
        this.emit();
        setTimeout(() => this.pump(), this.retryDelayMs);
        this.pump();
        return;
      }
      item.state = "failed";
      item.error = err instanceof Error ? err.message : String(err ?? "Upload failed");
      this.emit();
      this.pump();
    }
  }
}

/**
 * "name.ext" → "name (1).ext", "name (2).ext", … against a set of taken
 * names (case-insensitive, matching how the Drive lists compare). Mutates
 * and returns via the set so a whole batch can be deduped in one pass.
 */
export function dedupeName(name: string, taken: Set<string>): string {
  const has = (n: string) => [...taken].some((t) => t.toLowerCase() === n.toLowerCase());
  if (!has(name)) {
    taken.add(name);
    return name;
  }
  const dot = name.lastIndexOf(".");
  const base = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot) : "";
  for (let n = 1; n < 1000; n++) {
    const candidate = `${base} (${n})${ext}`;
    if (!has(candidate)) {
      taken.add(candidate);
      return candidate;
    }
  }
  const fallback = `${base} (${Date.now()})${ext}`;
  taken.add(fallback);
  return fallback;
}
