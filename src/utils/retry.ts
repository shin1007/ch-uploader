export interface RetryOptions {
  attempts?: number;
  delayMs?: number;
  label?: string;
}

/**
 * ダッシュボードの遅延読み込みやAngular Materialのアニメーション待ちなど、
 * 一時的に失敗しうる操作をリトライする。
 */
export async function retry<T>(fn: () => Promise<T>, options: RetryOptions = {}): Promise<T> {
  const { attempts = 3, delayMs = 1000, label = 'operation' } = options;

  let lastError: unknown;
  for (let i = 1; i <= attempts; i++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (i < attempts) {
        console.warn(`[retry] ${label} 失敗 (${i}/${attempts})。${delayMs}ms後に再試行します。`, err);
        await new Promise((r) => setTimeout(r, delayMs));
      }
    }
  }
  throw lastError;
}
