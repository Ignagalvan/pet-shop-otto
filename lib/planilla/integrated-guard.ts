export function integratedReviewEnabled() {
  if (process.env.NODE_ENV !== 'development' || process.env.OTTO_INTEGRATED_REVIEW !== '1' || process.env.NETLIFY || process.env.VERCEL) return false
  try { const url = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? ''); return ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) && url.port === '54321' } catch { return false }
}
