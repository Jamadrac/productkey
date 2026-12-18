import React, { useEffect, useState } from 'react'
import { apiRequest } from '../api'

const formatPrice = (price, currency) => new Intl.NumberFormat(undefined, {
  style: 'currency', currency: currency || 'ZMW',
}).format(price / 100)

const Marketplace = ({ onShowLogin }) => {
  const [apps, setApps] = useState([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    apiRequest('/api/licenses/apps')
      .then(({ apps: products }) => setApps(products))
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false))
  }, [])

  return (
    <main className="min-h-screen bg-slate-950 text-white">
      <header className="mx-auto flex max-w-7xl items-center justify-between px-6 py-6">
        <div className="text-lg font-bold tracking-tight">Key<span className="text-emerald-400">desk</span></div>
        <button onClick={onShowLogin} className="rounded-full border border-white/20 px-5 py-2 text-sm font-semibold hover:bg-white/10">Sign in</button>
      </header>
      <section className="mx-auto max-w-7xl px-6 pb-16 pt-12">
        <div className="max-w-3xl">
          <p className="mb-4 text-sm font-semibold uppercase tracking-[0.24em] text-emerald-300">Software, licensed simply</p>
          <h1 className="text-4xl font-bold leading-tight md:text-6xl">One place for your apps and licenses.</h1>
          <p className="mt-5 max-w-2xl text-lg text-slate-300">Purchase software licenses, keep your keys in one account, and manage which PCs are activated.</p>
        </div>
        <div className="mt-12">
          <div className="mb-5 flex items-end justify-between">
            <div><h2 className="text-2xl font-semibold">Available apps</h2><p className="mt-1 text-sm text-slate-400">Licenses are emailed after payment confirmation.</p></div>
          </div>
          {loading && <p className="text-slate-300">Loading products…</p>}
          {error && <div className="rounded-xl border border-rose-400/30 bg-rose-400/10 p-4 text-rose-100">{error}. Check that the backend and database are running.</div>}
          {!loading && !error && apps.length === 0 && <div className="rounded-2xl border border-white/10 bg-white/5 p-8 text-slate-300">No apps are listed yet. Sign in as an administrator to add the first product.</div>}
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {apps.map((app) => (
              <article key={app.id} className="flex flex-col rounded-2xl border border-white/10 bg-white/[0.06] p-6 shadow-xl shadow-black/10">
                <div className="mb-5 flex items-start justify-between gap-4">
                  <div><h3 className="text-xl font-semibold">{app.name}</h3><p className="mt-1 text-sm text-slate-400">{app.durationDays} days of access</p></div>
                  <span className="rounded-full bg-emerald-400/10 px-3 py-1 text-xs font-medium text-emerald-300">{app.maxDevices} PC{app.maxDevices === 1 ? '' : 's'}</span>
                </div>
                <div className="mt-auto flex items-center justify-between border-t border-white/10 pt-5">
                  <span className="text-xl font-bold">{formatPrice(app.price, app.currency)}</span>
                  <button onClick={onShowLogin} className="rounded-xl bg-emerald-400 px-4 py-2 text-sm font-bold text-slate-950 hover:bg-emerald-300">Get license</button>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>
    </main>
  )
}

export default Marketplace