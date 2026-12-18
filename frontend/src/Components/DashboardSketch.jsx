import React, { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { apiRequest } from '../api'
import { payForLicense } from '../payment'

const isAdmin = (user) => String(user?.role || '').trim().toUpperCase() === 'SUPERUSER'
const formatPrice = (price, currency) => new Intl.NumberFormat(undefined, {
  style: 'currency', currency: currency || 'ZMW',
}).format(price / 100)
const prettyDate = (date) => new Date(date).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })

const DashboardSketch = ({ user, onLogout }) => {
  const [apps, setApps] = useState([])
  const [licenses, setLicenses] = useState([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState('')
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [product, setProduct] = useState({ name: '', slug: '', price: '', currency: 'ZMW', durationDays: '365', maxDevices: '1' })
  const admin = isAdmin(user)

  const loadData = useCallback(async () => {
    setError('')
    try {
      const [productData, licenseData] = await Promise.all([
        apiRequest('/api/licenses/apps'),
        apiRequest('/api/licenses/mine'),
      ])
      setApps(productData.apps)
      setLicenses(licenseData.licenses)
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { loadData() }, [loadData])

  const act = async (label, action) => {
    setBusy(label)
    setNotice('')
    setError('')
    try {
      const result = await action()
      setNotice(result?.message || 'Done.')
      await loadData()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy('')
    }
  }

  const purchase = (app, keyId) => {
    setBusy(`purchase-${app.id}-${keyId || 'new'}`)
    setNotice('')
    setError('')
    payForLicense(app.id, keyId, {
      onSuccess: async (result) => {
        setNotice(result.warning || 'Payment confirmed. Your license key has been emailed and added to your account.')
        await loadData()
        setBusy('')
      },
      onError: (err) => { setError(err.message); setBusy('') },
      onClose: () => setBusy(''),
      onPending: () => { setNotice('Payment is pending confirmation. Your license will appear after Lenco confirms the payment.'); setBusy('') },
    }).catch((err) => { setError(err.message); setBusy('') })
  }

  const createProduct = async (event) => {
    event.preventDefault()
    await act('create-app', () => apiRequest('/api/licenses/apps', {
      method: 'POST',
      body: JSON.stringify({
        ...product,
        slug: product.slug || product.name.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
        price: Math.round(Number(product.price) * 100),
        durationDays: Number(product.durationDays),
        maxDevices: Number(product.maxDevices),
      }),
    }))
    setProduct({ name: '', slug: '', price: '', currency: 'ZMW', durationDays: '365', maxDevices: '1' })
  }

  const deactivate = (activationId) => act(`device-${activationId}`, () => apiRequest(`/api/licenses/activations/${activationId}`, { method: 'DELETE' }))
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-5 py-5">
          <div><p className="text-sm font-bold uppercase tracking-[0.18em] text-emerald-700">Keydesk</p><h1 className="mt-1 text-xl font-bold">{admin ? 'Admin Panel' : 'My licenses'}</h1></div>
          <div className="flex items-center gap-4">
            {admin && <Link to="/admin" className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800">Admin Panel</Link>}
            <span className="text-right text-sm text-slate-500">
              <span className="block">{user?.email}</span>
              <span className="block text-xs font-semibold uppercase tracking-wide text-emerald-700">{user?.role || 'User'}</span>
            </span>
            <button onClick={onLogout} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold hover:bg-slate-50">Sign out</button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-8 px-5 py-8">
        {notice && <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">{notice}</div>}
        {error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900">{error}</div>}
        {loading && <p className="text-sm text-slate-500">Loading your account…</p>}

        <section>
          <div className="mb-4"><h2 className="text-xl font-bold">Available software</h2><p className="mt-1 text-sm text-slate-500">Choose a license. Orders remain pending until payment is confirmed.</p></div>
          {apps.length === 0 && !loading && <p className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-sm text-slate-500">No products are available yet.</p>}
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {apps.map((app) => (
              <article key={app.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="flex items-start justify-between gap-3"><div><h3 className="font-semibold">{app.name}</h3><p className="mt-1 text-sm text-slate-500">{app.durationDays} days · up to {app.maxDevices} PC{app.maxDevices === 1 ? '' : 's'}</p></div><span className="font-bold">{formatPrice(app.price, app.currency)}</span></div>
                <button disabled={busy !== ''} onClick={() => purchase(app)} className="mt-5 w-full rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-700 disabled:opacity-50">{busy === `purchase-${app.id}-new` ? 'Opening checkout…' : 'Purchase license'}</button>
              </article>
            ))}
          </div>
        </section>

        <section>
          <div className="mb-4"><h2 className="text-xl font-bold">Your licenses</h2><p className="mt-1 text-sm text-slate-500">Your key is visible here after payment confirmation and is also sent to your email.</p></div>
          {licenses.length === 0 && !loading && <p className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-sm text-slate-500">No licenses yet. Purchased licenses will appear here.</p>}
          <div className="space-y-4">
            {licenses.map((license) => (
              <article key={license.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div><div className="flex items-center gap-3"><h3 className="font-semibold">{license.app.name}</h3><span className={`rounded-full px-2.5 py-1 text-xs font-bold ${license.status === 'ACTIVE' ? 'bg-emerald-100 text-emerald-800' : license.status === 'EXPIRED' ? 'bg-amber-100 text-amber-800' : 'bg-rose-100 text-rose-800'}`}>{license.status}</span></div><p className="mt-2 text-sm text-slate-500">Expires {prettyDate(license.expiresAt)} · {license.activations.length}/{license.app.maxDevices} PCs used</p></div>
                  {license.status !== 'REVOKED' && <button disabled={busy !== ''} onClick={() => purchase(license.app, license.id)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold hover:bg-slate-50 disabled:opacity-50">Renew</button>}
                </div>
                <div className="mt-4 flex flex-wrap items-center gap-2 rounded-xl bg-slate-950 px-4 py-3 text-white"><span className="mr-2 text-xs uppercase tracking-wider text-slate-400">License key</span><code className="break-all font-mono text-sm">{license.key}</code><button onClick={() => navigator.clipboard?.writeText(license.key)} className="ml-auto rounded-lg bg-white/10 px-3 py-1.5 text-xs font-semibold hover:bg-white/20">Copy</button></div>
                {license.activations.length > 0 && <div className="mt-4 space-y-2"><h4 className="text-sm font-semibold">Activated PCs</h4>{license.activations.map((device) => <div key={device.id} className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 px-3 py-2 text-sm"><span className="break-all text-slate-600">{device.deviceId}</span><button disabled={busy !== ''} onClick={() => deactivate(device.id)} className="shrink-0 text-xs font-semibold text-rose-700 hover:underline">Deactivate</button></div>)}</div>}
              </article>
            ))}
          </div>
        </section>

        {admin && <section className="grid gap-6 lg:grid-cols-2">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-lg font-bold">Create product</h2>
            <p className="mb-4 mt-1 text-sm text-slate-500">Prices are entered in major currency units; the API stores minor units.</p>
            <form onSubmit={createProduct} className="grid gap-3 sm:grid-cols-2">
              <input required value={product.name} onChange={(e) => setProduct({ ...product, name: e.target.value })} placeholder="Product name" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              <input value={product.slug} onChange={(e) => setProduct({ ...product, slug: e.target.value })} placeholder="slug (auto-generated)" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              <input required min="0" step="0.01" type="number" value={product.price} onChange={(e) => setProduct({ ...product, price: e.target.value })} placeholder="Price" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              <input required maxLength="3" value={product.currency} onChange={(e) => setProduct({ ...product, currency: e.target.value.toUpperCase() })} placeholder="Currency (ZMW)" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              <input required min="1" type="number" value={product.durationDays} onChange={(e) => setProduct({ ...product, durationDays: e.target.value })} placeholder="Duration (days)" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              <input required min="1" type="number" value={product.maxDevices} onChange={(e) => setProduct({ ...product, maxDevices: e.target.value })} placeholder="PC limit" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              <button disabled={busy !== ''} className="rounded-lg bg-emerald-700 px-4 py-2 font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 sm:col-span-2">{busy === 'create-app' ? 'Saving…' : 'Add product'}</button>
            </form>
          </div>
        </section>}
      </main>
    </div>
  )
}

export default DashboardSketch
