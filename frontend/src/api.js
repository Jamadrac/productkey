export const API_BASE = import.meta.env.VITE_API_URL || (() => {
  try {
    const url = new URL(window.location.origin)
    if (url.protocol === 'https:' && url.hostname !== 'localhost') return url.origin
    return `${url.protocol}//${url.hostname}:5000`
  } catch {
    return ''
  }
})()

export const apiRequest = async (path, options = {}) => {
  const token = localStorage.getItem('token')
  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(data.message || 'Request failed')
  return data
}
