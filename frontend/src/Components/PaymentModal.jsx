import React, { useState } from 'react'

const PaymentModal = ({ app, onClose }) => {
  const [processing, setProcessing] = useState(false)
  const [paid, setPaid] = useState(false)

  const handlePay = () => {
    setProcessing(true)
    // Mock payment flow
    setTimeout(() => {
      setProcessing(false)
      setPaid(true)
    }, 1200)
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
      <div className="bg-white rounded-lg shadow-lg w-full max-w-lg p-6">
        <div className="flex justify-between items-start">
          <div>
            <h3 className="text-xl font-bold">Purchase: {app.name}</h3>
            <p className="text-sm text-gray-600 mt-1">{app.desc}</p>
          </div>
          <button onClick={onClose} className="text-gray-500">✕</button>
        </div>

        <div className="mt-4">
          <div className="flex items-center justify-between border rounded p-3">
            <div>
              <div className="text-sm text-gray-600">Price</div>
              <div className="text-lg font-semibold">${app.price}</div>
            </div>
            <div className="text-right">
              <div className="text-sm text-gray-600">License type</div>
              <div className="text-sm">Single-user</div>
            </div>
          </div>

          <div className="mt-4">
            {!paid ? (
              <>
                <p className="text-sm text-gray-700">This is a UI sketch. Clicking "Pay" will simulate a successful purchase.</p>
                <div className="mt-4 flex items-center gap-3">
                  <button
                    onClick={handlePay}
                    className="px-4 py-2 bg-green-600 text-white rounded"
                    disabled={processing}
                  >
                    {processing ? 'Processing...' : `Pay $${app.price}`}
                  </button>
                  <button onClick={onClose} className="px-4 py-2 border rounded">Cancel</button>
                </div>
              </>
            ) : (
              <div className="p-4 bg-green-50 rounded">
                <div className="font-semibold text-green-700">Payment successful</div>
                <div className="text-sm text-gray-700 mt-2">A license key would be generated and delivered to the user in a real flow.</div>
                <div className="mt-4 flex gap-3">
                  <button onClick={onClose} className="px-4 py-2 bg-blue-600 text-white rounded">Close</button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

export default PaymentModal
