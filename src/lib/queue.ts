export interface TaskQueueOptions {
  concurrency?: number;
  interval?: number;
  intervalCap?: number;
  autoStart?: boolean;
}

export interface TaskQueueAddOptions {
  signal?: AbortSignal;
  priority?: number;
}

type TaskFunction<T> = (options: { signal?: AbortSignal }) => Promise<T> | T;

type Task<T = unknown> = {
  fn: TaskFunction<T>;
  options: TaskQueueAddOptions;
  priority: number;
  resolve: (value: T) => void;
  reject: (reason?: unknown) => void;
  abortCleanup?: () => void;
};

function getAbortReason(signal: AbortSignal): unknown {
  return signal.reason !== undefined
    ? signal.reason
    : new DOMException('The operation was aborted.', 'AbortError');
}

export class TaskQueue {
  #concurrency: number;
  #interval: number;
  #intervalCap: number;
  #isIntervalIgnored: boolean;
  #intervalStartTimes: number[] = [];
  #rateTimer: ReturnType<typeof setTimeout> | undefined;
  #isPaused: boolean;
  #queue: Task<any>[] = [];
  #pending = 0;
  #listeners = {
    empty: new Set<() => void>(),
    idle: new Set<() => void>()
  };

  constructor(options: TaskQueueOptions = {}) {
    const {
      concurrency = Number.POSITIVE_INFINITY,
      interval = 0,
      intervalCap = Number.POSITIVE_INFINITY,
      autoStart = true
    } = options;

    if (!(typeof concurrency === 'number' && concurrency >= 1)) {
      throw new TypeError(`Expected \`concurrency\` to be a number from 1 and up.`);
    }

    if (!(Number.isFinite(interval) && interval >= 0)) {
      throw new TypeError(`Expected \`interval\` to be a finite number >= 0.`);
    }

    if (!(typeof intervalCap === 'number' && intervalCap >= 1)) {
      throw new TypeError(`Expected \`intervalCap\` to be a number from 1 and up.`);
    }

    this.#concurrency = concurrency;
    this.#interval = interval;
    this.#intervalCap = intervalCap;
    this.#isIntervalIgnored = intervalCap === Number.POSITIVE_INFINITY || interval === 0;
    this.#isPaused = !autoStart;
  }

  get concurrency() {
    return this.#concurrency;
  }

  set concurrency(value: number) {
    if (!(typeof value === 'number' && value >= 1)) {
      throw new TypeError(`Expected \`concurrency\` to be a number from 1 and up.`);
    }

    this.#concurrency = value;
    this.#processQueue();
  }

  get size() {
    return this.#queue.length;
  }

  get pending() {
    return this.#pending;
  }

  get isPaused() {
    return this.#isPaused;
  }

  add<T>(fn: TaskFunction<T>, options: TaskQueueAddOptions = {}): Promise<T> {
    const { signal } = options;

    if (signal?.aborted) {
      return Promise.reject(getAbortReason(signal));
    }

    return new Promise<T>((resolve, reject) => {
      const task: Task<T> = {
        fn,
        options,
        priority: options.priority ?? 0,
        resolve,
        reject
      };

      this.#enqueue(task);

      if (signal) {
        const onAbort = () => {
          const index = this.#queue.indexOf(task);
          if (index === -1) return;

          this.#queue.splice(index, 1);
          reject(getAbortReason(signal));
          this.#emitIfNeeded();
        };

        signal.addEventListener('abort', onAbort, { once: true });
        task.abortCleanup = () => signal.removeEventListener('abort', onAbort);
      }

      this.#processQueue();
    });
  }

  start() {
    if (!this.#isPaused) return this;

    this.#isPaused = false;
    this.#processQueue();
    return this;
  }

  pause() {
    this.#isPaused = true;
  }

  clear(reason: unknown = new DOMException('The operation was aborted.', 'AbortError')) {
    const tasks = this.#queue.splice(0);

    for (const task of tasks) {
      task.abortCleanup?.();
      task.reject(reason);
    }

    if (this.#rateTimer !== undefined) {
      clearTimeout(this.#rateTimer);
      this.#rateTimer = undefined;
    }

    this.#emitIfNeeded();
  }

  onEmpty(): Promise<void> {
    if (this.#queue.length === 0) return Promise.resolve();
    return this.#waitFor('empty');
  }

  onIdle(): Promise<void> {
    if (this.#queue.length === 0 && this.#pending === 0) return Promise.resolve();
    return this.#waitFor('idle');
  }

  #enqueue(task: Task<any>) {
    let index = this.#queue.length;

    for (let i = 0; i < this.#queue.length; i++) {
      if (this.#queue[i].priority < task.priority) {
        index = i;
        break;
      }
    }

    this.#queue.splice(index, 0, task);
  }

  #allowStart(now: number) {
    if (this.#isIntervalIgnored) return true;

    while (
      this.#intervalStartTimes.length &&
      now - this.#intervalStartTimes[0] >= this.#interval
    ) {
      this.#intervalStartTimes.shift();
    }

    if (this.#intervalStartTimes.length < this.#intervalCap) return true;

    if (this.#rateTimer === undefined) {
      const delay = Math.max(1, this.#interval - (now - this.#intervalStartTimes[0]));
      this.#rateTimer = setTimeout(() => {
        this.#rateTimer = undefined;
        this.#processQueue();
      }, delay);
    }

    return false;
  }

  #processQueue() {
    if (this.#isPaused) return;

    while (this.#queue.length && this.#pending < this.#concurrency) {
      const now = Date.now();
      if (!this.#allowStart(now)) break;

      const task = this.#queue.shift()!;
      this.#start(task, now);
    }

    if (this.#queue.length === 0 && this.#rateTimer !== undefined) {
      clearTimeout(this.#rateTimer);
      this.#rateTimer = undefined;
    }

    this.#emitIfNeeded();
  }

  #start(task: Task<any>, now: number) {
    this.#pending++;

    if (!this.#isIntervalIgnored) {
      this.#intervalStartTimes.push(now);
    }

    const { signal } = task.options;
    let removeAbortListener: (() => void) | undefined;

    const run = async () => {
      try {
        signal?.throwIfAborted();

        let operation: Promise<unknown> = Promise.resolve().then(() => task.fn({ signal }));

        if (signal) {
          const abortPromise = new Promise<never>((_, reject) => {
            if (signal.aborted) {
              reject(getAbortReason(signal));
              return;
            }

            const onAbort = () => reject(getAbortReason(signal));
            signal.addEventListener('abort', onAbort, { once: true });
            removeAbortListener = () => signal.removeEventListener('abort', onAbort);
          });

          operation = Promise.race([operation, abortPromise]);
        }

        task.resolve(await operation);
      } catch (error) {
        task.reject(error);
      } finally {
        task.abortCleanup?.();
        removeAbortListener?.();
        this.#pending--;
        this.#processQueue();
      }
    };

    void run();
  }

  #emitIfNeeded() {
    if (this.#queue.length === 0) {
      this.#emit('empty');
    }

    if (this.#queue.length === 0 && this.#pending === 0) {
      this.#emit('idle');
    }
  }

  #emit(event: 'empty' | 'idle') {
    this.#listeners[event].forEach((listener) => listener());
  }

  #waitFor(event: 'empty' | 'idle'): Promise<void> {
    return new Promise((resolve) => {
      const listener = () => {
        this.#listeners[event].delete(listener);
        resolve();
      };

      this.#listeners[event].add(listener);
    });
  }
}
