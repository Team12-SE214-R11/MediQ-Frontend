/** Chỉ quay lại đường dẫn nội bộ; không điều hướng ra ngoài qua query đăng nhập. */
export function safeLoginRedirect(target: string | null | undefined): string {
  if (!target || !target.startsWith('/') || target.startsWith('//') || target.includes('\\')) return '/'
  if (Array.from(target).some((character) => character.charCodeAt(0) <= 32 || character.charCodeAt(0) === 127)) return '/'
  try {
    const url = new URL(target, 'https://mediq.invalid')
    if (url.origin !== 'https://mediq.invalid') return '/'
    // Các màn xác thực và tạm khoá không phải đích quay lại sau đăng nhập.
    if (/^\/(?:login|register|verify-email(?:-pending|-success)?|forgot-password|suspended)(?:\/|$)/i.test(decodeURIComponent(url.pathname))) return '/'
    return url.pathname + url.search + url.hash
  } catch {
    return '/'
  }
}
