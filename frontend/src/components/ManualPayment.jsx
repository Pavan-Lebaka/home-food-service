import { useState } from 'react';
import { BRAND_INFO } from '../data/products';
import { formatCurrency, generateWhatsAppOrderMessage, getWhatsAppOrderUrl } from '../lib/whatsapp';

export default function ManualPayment({ order, onDone }) {
  const [notice, setNotice] = useState('');
  const amount = formatCurrency(order.grand_total);
  const details = {
    orderId: order.id, name: order.customer_name, phone: order.phone,
    address: order.address, pincode: order.pincode, notes: order.notes,
    deliveryFee: Number(order.delivery_fee), paymentMethod: order.payment_method
  };
  const params = new URLSearchParams({
    pa: BRAND_INFO.upiId, pn: BRAND_INFO.name, am: Number(order.grand_total).toFixed(2),
    cu: 'INR', tn: 'Order ' + order.id
  });
  const upi = 'upi://pay?' + params.toString().replaceAll('+', '%20');

  async function copy(value, success) {
    try {
      await navigator.clipboard.writeText(value);
      setNotice(success);
    } catch {
      setNotice('Copy is unavailable in this browser. Select the UPI ID or open the prepared WhatsApp message.');
    }
  }

  return <main className="manual-payment success-card">
    <h1>Order saved</h1>
    <p>Order reference <strong>{order.id}</strong></p>
    <ul>{order.items.map((item, index) => <li key={index}>
      {item.name} · {item.variant} × {item.quantity} — {formatCurrency(item.itemTotal)}
    </li>)}</ul>
    <p>Items {formatCurrency(order.subtotal)} · Delivery {formatCurrency(order.delivery_fee)}</p>
    <section>
      <h2>1. Pay {amount} by UPI</h2>
      <p>Open your UPI app or enter <strong>{BRAND_INFO.upiId}</strong> on your phone. Check the payee and amount before approving.</p>
      <div className="manual-actions">
        <a className="btn-place-order" href={upi}>Open UPI app · {amount}</a>
        <button className="btn-return-home" type="button" onClick={() => copy(BRAND_INFO.upiId, 'UPI ID copied.')}>Copy UPI ID</button>
      </div>
      <p>Already paid? Skip to step 2. If your bank shows a pending payment, check its status before trying again.</p>
    </section>
    <section>
      <h2>2. Send the screenshot to the kitchen</h2>
      <p>Save a screenshot of the successful payment. Open the kitchen chat below, send the prepared order details, and attach the screenshot in the same chat. To send them together, copy the details and paste them as the photo caption.</p>
      <div className="manual-actions">
        <a className="btn-place-order" href={getWhatsAppOrderUrl(order.items, details)} target="_blank" rel="noopener noreferrer">Open kitchen WhatsApp</a>
        <button className="btn-return-home" type="button" onClick={() => copy(generateWhatsAppOrderMessage(order.items, details), 'Order details copied.')}>Copy order details</button>
      </div>
      <p>Payment stays pending until the kitchen checks the transfer.</p>
    </section>
    <p role="status">{notice}</p>
    <button className="btn-return-home" type="button" onClick={onDone}>Finish and return to store</button>
  </main>;
}
