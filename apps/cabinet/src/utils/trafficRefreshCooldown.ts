export function trafficRetryCooldownTimestamp(
  error: unknown,
  now = Date.now(),
  minimumCooldownMs = 30_000,
): number | null {
  if (!error || typeof error !== 'object') return null;

  const response = (error as { response?: { status?: number; headers?: Record<string, unknown> } })
    .response;
  if (response?.status !== 429) return null;

  const rawRetryAfter = response.headers?.['retry-after'] ?? response.headers?.['Retry-After'];
  const seconds = Number(rawRetryAfter);
  let retryAfterMs = 0;

  if (Number.isFinite(seconds) && seconds >= 0) {
    retryAfterMs = seconds * 1000;
  } else if (typeof rawRetryAfter === 'string') {
    const retryAt = Date.parse(rawRetryAfter);
    if (Number.isFinite(retryAt)) retryAfterMs = Math.max(0, retryAt - now);
  }

  return now + Math.max(minimumCooldownMs, retryAfterMs) - minimumCooldownMs;
}
