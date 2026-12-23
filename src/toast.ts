export type ToastVariant = 'info' | 'success' | 'warning' | 'error'

export type ToastPayload = {
  id: number
  message: string
  variant: ToastVariant
  duration: number
}

let toastSeed = 0

/**
 * 发送全局磨砂玻璃轻提示，替代原生 window.alert。
 */
export function notifyToast(
  message: string,
  variant: ToastVariant = 'info',
  duration = 3200,
) {
  if (typeof window === 'undefined') return
  toastSeed += 1
  const detail: ToastPayload = {
    id: Date.now() + toastSeed,
    message,
    variant,
    duration,
  }
  window.dispatchEvent(new CustomEvent<ToastPayload>('pretend:toast', { detail }))
}
