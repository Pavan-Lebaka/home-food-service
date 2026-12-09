import React, { useEffect, useState } from 'react';
import { paymentApi } from '../lib/api';

let loading;
function loadCheckout() {
  if (window.Razorpay) return Promise.resolve();
  if (!loading)
    loading = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.onload = resolve;
      script.onerror = () => {
        loading = null;
        script.remove();
        reject(new Error('Payment window could not load.'));
      };
      document.head.appendChild(script);
    });
  return loading;
}
export default function GatewayReceipt({ session, onPaid, onExit }) {
  const [order, setOrder] = useState(null),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  const confirmationKey = 'kitchen-confirming-' + session.id;
  const [confirming, setConfirming] = useState(() => sessionStorage.getItem(confirmationKey) === 'yes');
  async function check(refresh = false) {
    const result = await paymentApi('receipt/' + session.id, { token: session.token, refresh });
    setOrder(result);
    setError('');
    if (result.payment_status === 'Paid') {
      sessionStorage.removeItem(confirmationKey);
      onPaid();
    }
    return result;
  }
  useEffect(() => {
    let alive = true;
    const poll = async () => {
      try {
        const result = await paymentApi('receipt/' + session.id, { token: session.token });
        if (!alive) return;
        setOrder(result);
        setError('');
        if (result.payment_status === 'Paid') {
          sessionStorage.removeItem(confirmationKey);
          onPaid();
          return;
        }
        if (result.payment_status === 'Refunded') return;
      } catch {
        if (alive) setError('Unable to check payment. Your reference is saved.');
      }
      if (alive) timer = setTimeout(poll, 5000);
    };
    let timer;
    poll();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [session.id]);
  async function pay() {
    setBusy(true);
    try {
      const latest = await check(true);
      if (latest.payment_status !== 'Pending') {
        setBusy(false);
        return;
      }
      await loadCheckout();
      new window.Razorpay({
        key: session.key,
        order_id: session.order_id,
        amount: session.amount,
        currency: 'INR',
        name: 'Bramarambika Home Foods',
        handler: async () => {
          sessionStorage.setItem(confirmationKey, 'yes');
          setConfirming(true);
          try {
            await check(true);
          } catch {
            setError('Checking payment. Please keep your order reference.');
          } finally {
            setBusy(false);
          }
        },
        modal: { ondismiss: () => setBusy(false) },
      }).open();
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  }
  const pending = order?.payment_status === 'Pending';
  return (
    <main className="gateway-receipt success-card">
      <h1>
        {pending
          ? confirming
            ? 'Checking your payment'
            : 'Complete payment'
          : order?.payment_status === 'Paid'
            ? 'Payment received'
            : order?.payment_status || 'Checking payment…'}
      </h1>
      <p>
        Order reference <strong>{session.id}</strong>
      </p>
      {order && (
        <>
          <ul>
            {order.items.map((i, n) => (
              <li key={n}>
                {i.name} · {i.variant} × {i.quantity}
              </li>
            ))}
          </ul>
          <p>
            Delivery ₹{order.delivery_fee} · <strong>Total ₹{order.grand_total}</strong>
          </p>
          <p>
            {order.address} · {order.pincode}
          </p>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      {pending && (
        <>
          <p>If your bank already debited you, check the status before paying again.</p>
          <button disabled={busy || confirming} className="btn-place-order" onClick={pay}>
            Pay ₹{session.amount / 100}
          </button>
        </>
      )}
      <button
        className="btn-return-home"
        disabled={busy}
        onClick={() => check(true).catch(() => setError('Please try again.'))}
      >
        Check payment status
      </button>
      <button
        className="btn-return-home"
        disabled={busy}
        onClick={() => onExit(Boolean(order && !pending))}
      >
        {pending ? 'Back to store' : 'Continue shopping'}
      </button>
    </main>
  );
}
