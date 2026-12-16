// Retry with exponential backoff for transient Sarvam errors.
// 429 = rate limited; 5xx = server error / model overloaded (503).

export function isRetryableStatus(status: number | undefined): boolean {
  return status === 429 || (status !== undefined && status >= 500 && status <= 599);
}

export interface RetryOptions {
  retries?: number;     // retries after the first attempt
  baseDelayMs?: number; // 1s, 2s, 4s, ... (+ up to 20% jitter)
  label?: string;
  sleep?: (ms: number) => Promise<void>; // injectable for tests
}

export async function withRetry<T>(fn: () => Promise<T>, opts: RetryOptions = {}): Promise<T> {
  const { retries = 3, baseDelayMs = 1000, label = "request", sleep = (ms) => new Promise((r) => setTimeout(r, ms)) } = opts;
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn();
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode;
      if (!isRetryableStatus(status) || attempt >= retries) throw err;
      const delay = Math.round(baseDelayMs * 2 ** attempt * (1 + Math.random() * 0.2));
      console.warn(`[retry] ${label} got HTTP ${status}; retry ${attempt + 1}/${retries} in ${delay}ms`);
      await sleep(delay);
    }
  }
}
