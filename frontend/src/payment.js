import { apiRequest } from './api'

const loadLenco = () => new Promise((resolve, reject) => {
  if (window.LencoPay) return resolve()
  const existing = document.querySelector('script[data-lenco-inline]')
  if (existing) {
    existing.addEventListener('load', resolve, { once: true })
    existing.addEventListener('error', () => reject(new Error('Unable to load payment checkout.')), { once: true })
    return
  }
  const script = document.createElement('script')
  script.src = 'https://pay.lenco.co/js/v1/inline.js'
  script.async = true
  script.dataset.lencoInline = 'true'
  script.onload = () => resolve()
  script.onerror = () => reject(new Error('Unable to load payment checkout.'))
  document.body.appendChild(script)
})

export const payForLicense = async (appId, keyId, { onSuccess, onError, onClose, onPending } = {}) => {
  const isRenewal = Boolean(keyId)
  const endpoint = isRenewal
    ? '/api/payment/lenco/renew-license-payment'
    : '/api/payment/lenco/initiate-license-payment'
  const body = isRenewal ? { keyId } : { appId }
  const { data: checkout } = await apiRequest(endpoint, {
    method: 'POST',
    body: JSON.stringify(body),
  })
  await loadLenco()
  if (!window.LencoPay) throw new Error('Payment checkout failed to load.')

  window.LencoPay.getPaid({
    ...checkout,
    onSuccess: async () => {
      try {
        const result = await apiRequest('/api/payment/lenco/confirm-license-payment', {
          method: 'POST',
          body: JSON.stringify({ reference: checkout.reference }),
        })
        onSuccess?.(result)
      } catch (error) {
        onError?.(error)
      }
    },
    onClose: () => onClose?.(),
    onConfirmationPending: () => onPending?.(),
  })
}
