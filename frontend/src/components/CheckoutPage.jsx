import { useLanguage } from '../context/LanguageContext.jsx';
import React, { useState, useEffect, useMemo } from 'react';
import {
  ArrowLeft, MapPin, Phone, User,
  Truck, CheckCircle2, AlertCircle, Loader2, Check,
  ShoppingBag, Clock, FileText, ChevronRight, ChevronDown,
  MessageCircle, PackageCheck, ShieldCheck, ShoppingCart
} from 'lucide-react';
import { BRAND_INFO } from '../data/products.js';
import GatewayReceipt from './GatewayReceipt';
import { createOrderApi, paymentApi } from '../lib/api.js';
import {
  FREE_DELIVERY_THRESHOLD,
  calculateDeliveryFee
} from '../lib/shipping.js';
import { getWhatsAppOrderUrl } from '../lib/whatsapp.js';
import confetti from 'canvas-confetti';
import './checkout.css';

export default function CheckoutPage({
  cartItems = [],
  onBackToStore,
  onClearCart
}) {
  // Start with clean empty customer details
  const [formData, setFormData] = useState({
    name: '',
    phone: '',
    email: '',
    address: '',
    city: '',
    state: '',
    pincode: '',
    notes: ''
  });

  // Clear any legacy cached details from browser on load
  useEffect(() => {
    try {
      localStorage.removeItem('bramarambika_customer_details');
    } catch (e) { }
  }, []);

  const { t } = useLanguage();
  const [formWarning, setFormWarning] = useState('');

  // Form errors & submission
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [createdOrder, setCreatedOrder] = useState(null);

  const cartSignature = JSON.stringify(cartItems.map(({ id, variantId, quantity }) => [id, variantId, quantity]));
  const [prepaid, setPrepaid] = useState(null);
  const [paymentSession,setPaymentSession]=useState(()=>{
    try {
      const saved = JSON.parse(sessionStorage.getItem('kitchen-payment'));
      return saved && (!cartItems.length || saved.cartSignature === cartSignature) ? saved : null;
    } catch { return null; }
  });
  useEffect(()=>{paymentApi('config').then(c=>setPrepaid(c.enabled)).catch(()=>setPrepaid(false));},[]);
  // Calculate pricing
  const itemsSubtotal = useMemo(() => {
    return cartItems.reduce((acc, item) => {
      const price = item.price || item.unitPrice || item.pricePerKg || 0;
      return acc + (price * item.quantity);
    }, 0);
  }, [cartItems]);

  const isFreeDelivery = itemsSubtotal >= FREE_DELIVERY_THRESHOLD;
  const deliveryFee = calculateDeliveryFee(itemsSubtotal);
  const grandTotal = itemsSubtotal + deliveryFee;

  // Clean navigation back to store
  const handleBackToStore = () => {
    setCreatedOrder(null);
    setFormData({
      name: '',
      phone: '',
      email: '',
      address: '',
      city: '',
      state: '',
      pincode: '',
      notes: ''
    });
    try {
      localStorage.removeItem('bramarambika_customer_details');
    } catch (e) { }
    onBackToStore && onBackToStore();
  };

  const handleInputChange = (field, val) => {
    setFormData(prev => ({ ...prev, [field]: val }));
    if (formWarning) setFormWarning('');
    if (errors[field]) {
      setErrors(prev => ({ ...prev, [field]: '' }));
    }
  };

  // Validate form with auto-scroll to first invalid input
  const validateForm = () => {
    const newErrors = {};
    if (!formData.name.trim()) newErrors.name = t('fieldRequiredError');
    if (!/^\d{10}$/.test(formData.phone.trim())) newErrors.phone = t('phoneNumberLabel');
    if (!formData.address.trim()) newErrors.address = t('streetLabel');
    if (!formData.city.trim()) newErrors.city = t('cityLabel');
    const cleanPin = formData.pincode.replace(/\D/g, '');
    if (!cleanPin || cleanPin.length !== 6) newErrors.pincode = t('pinError');

    setErrors(newErrors);
    const errorKeys = Object.keys(newErrors);
    if (errorKeys.length > 0) {
      const firstField = errorKeys[0];
      const targetEl = document.getElementById(`field-${firstField}`);
      if (targetEl) {
        targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
        setTimeout(() => targetEl.focus(), 300);
      }
      setFormWarning(t('requiredDetails'));
      return false;
    }

    setFormWarning('');
    return true;
  };

  // Submit Order to Backend
  const handlePlaceOrder = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    if (submitting || prepaid===null) return;
    if (!validateForm()) return;
    if (cartItems.length === 0) return;

    setSubmitting(true);

    const fullAddress = `${formData.address.trim()}${formData.city ? `, ${formData.city.trim()}` : ''}${formData.state ? `, ${formData.state.trim()}` : ''}`;

    const orderPayload = {
      customer_name: formData.name.trim(),
      phone: formData.phone.trim(),
      address: fullAddress,
      pincode: formData.pincode.trim(),
      notes: formData.notes.trim(),
      items: cartItems.map(item => ({
        id: item.id,
        variantId: item.variantId,
        variant: item.variantLabel || item.variant || '1kg',
        quantity: item.quantity
      })),
      grand_total: grandTotal,
    };

    try {
      // Store only a digest and random reference. A retry after reload can reuse the same order.
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(orderPayload)));
      const signature = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
      const key = 'kitchen-checkout-' + signature;
      const requestId = sessionStorage.getItem(key) || crypto.randomUUID();
      sessionStorage.setItem(key, requestId);
      if (prepaid) {
        const result = await paymentApi('checkout', { ...orderPayload, request_id: requestId });
        const session = { ...result, checkoutKey: key, cartSignature };
        sessionStorage.setItem('kitchen-payment', JSON.stringify(session));
        setPaymentSession(session);
        return;
      }
      const placedOrder = await createOrderApi({ ...orderPayload, request_id: requestId });
      setCreatedOrder(placedOrder);
      onClearCart?.();
      sessionStorage.removeItem(key);

      // Trigger festive celebration confetti
      try {
        confetti({
          particleCount: 80,
          spread: 70,
          origin: { y: 0.6 }
        });
      } catch (err) { }
    } catch (err) {
      setFormWarning(err.status === 409 ? t('cartChanged') : t('saveRetry'));
    } finally {
      setSubmitting(false);
    }
  };

  // -------------------------------------------------------------
  // VIEW: EMPTY CART STATE
  // -------------------------------------------------------------
  if(paymentSession) return <GatewayReceipt session={paymentSession} onPaid={()=>{
    if(sessionStorage.getItem(paymentSession.checkoutKey)){sessionStorage.removeItem(paymentSession.checkoutKey);if(cartSignature===paymentSession.cartSignature)onClearCart?.();}
  }} onExit={settled=>{if(settled)sessionStorage.removeItem('kitchen-payment');setPaymentSession(null);handleBackToStore();}}/>;
  if (cartItems.length === 0 && !createdOrder) {
    return (
      <div className="checkout-page-wrapper">
        <header className="checkout-header">
          <div className="checkout-header-inner">
            <div className="checkout-brand">
              <span className="checkout-brand-diya">🪔</span>
              <div>
                <div className="checkout-brand-title">Bramarambika Home Foods</div>
                <div className="checkout-brand-sub">Order request</div>
              </div>
            </div>
            <button type="button" onClick={onBackToStore} className="checkout-back-link">
              <ArrowLeft size={16} />
              <span>Back to Store</span>
            </button>
          </div>
        </header>

        <div className="success-screen-wrapper">
          <div className="success-card">
            <div className="success-icon-wrap" style={{ background: '#FFF1E8', color: '#8C2F1C' }}>
              <ShoppingBag size={36} />
            </div>
            <h2 className="success-title">Your Cart is Currently Empty</h2>
            <p style={{ color: '#6B7280', marginBottom: '1.5rem' }}>
              Add some of our freshly made Andhra pickles, arisalu, or crispy savouries to proceed with checkout.
            </p>
            <button type="button" onClick={onBackToStore} className="btn-place-order" style={{ maxWidth: '300px', margin: '0 auto' }}>
              <span>Browse Authentic Specials</span>
              <ChevronRight size={18} />
            </button>
          </div>
        </div>
      </div>
    );
  }

  // -------------------------------------------------------------
  // VIEW: ORDER SUCCESS / CONFIRMATION SCREEN
  // -------------------------------------------------------------
  if (createdOrder) {
    const whatsappOrderUrl = getWhatsAppOrderUrl(createdOrder.items || [], {
      orderId: createdOrder.id,
      name: createdOrder.customer_name,
      phone: createdOrder.phone,
      address: createdOrder.address,
      pincode: createdOrder.pincode,
      deliveryFee: createdOrder.delivery_fee ?? deliveryFee,
      paymentMethod: createdOrder.payment_method,
      notes: createdOrder.notes
    });

    return (
      <div className="checkout-page-wrapper">
        <header className="checkout-header">
          <div className="checkout-header-inner">
            <div className="checkout-brand">
              <span className="checkout-brand-diya">🪔</span>
              <div>
                <div className="checkout-brand-title">Bramarambika Home Foods</div>
                <div className="checkout-brand-sub">Order Acknowledgment</div>
              </div>
            </div>
            <button type="button" onClick={handleBackToStore} className="checkout-back-link">
              <ArrowLeft size={16} />
              <span>Return to Store</span>
            </button>
          </div>
        </header>

        <div className="success-screen-wrapper">
          <div className="success-card">
            <div className="success-icon-wrap" style={{ background: '#DCFCE7', color: '#15803D' }}>
              <CheckCircle2 size={44} />
            </div>
            <h2 className="success-title">Order request saved</h2>
            <p style={{ color: '#4B5563', fontSize: '1rem', marginBottom: '1rem' }}>
              Thank you, <strong>{createdOrder.customer_name}</strong>. Your website request has been saved. Send it to the kitchen on WhatsApp to continue; the kitchen still needs to confirm your order.
            </p>

            {createdOrder.id && <div className="order-id-chip" style={{ background: '#FFF9F6', border: '1.5px dashed #8C2F1C', padding: '8px 16px', borderRadius: '10px', display: 'inline-block', marginBottom: '1.25rem' }}>
              <span style={{ color: '#6B7280', fontSize: '0.85rem' }}>Website reference: </span>
              <strong style={{ color: '#8C2F1C', fontSize: '1.05rem', letterSpacing: '0.5px' }}>#{createdOrder.id}</strong>
            </div>}

            <div className="tracking-timeline request-next-steps">
              <div className="timeline-step completed"><div className="timeline-dot"><Check size={18} /></div><div className="timeline-label">Request saved</div><div className="timeline-sub">Website reference only</div></div>
              <div className="timeline-step active"><div className="timeline-dot"><MessageCircle size={18} /></div><div className="timeline-label">Send on WhatsApp</div><div className="timeline-sub">Kitchen confirmation is still needed</div></div>
            </div>

            {/* Order Receipt Card */}
            <div style={{ background: '#FAF5EE', borderRadius: '12px', padding: '1.25rem', textAlign: 'left', marginBottom: '1.5rem', border: '1px solid rgba(217, 154, 23, 0.25)' }}>
              <h4 style={{ margin: '0 0 10px', color: '#8C2F1C', fontSize: '0.95rem', fontWeight: 800 }}>
                📋 Order Receipt Summary
              </h4>

              {/* Items Table */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginBottom: '12px', borderBottom: '1px solid #E5E7EB', paddingBottom: '10px' }}>
                {(createdOrder.items || []).map((item, idx) => (
                  <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem' }}>
                    <span style={{ color: '#374151' }}>
                      {idx + 1}. {item.name} ({item.variant || '1kg'}) × {item.quantity}
                    </span>
                    <strong style={{ color: '#1F2937' }}>
                      ₹{((item.price || 0) * item.quantity).toLocaleString('en-IN')}
                    </strong>
                  </div>
                ))}
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px', fontSize: '0.88rem' }}>
                <span style={{ color: '#6B7280' }}>Customer:</span>
                <strong>{createdOrder.customer_name} ({createdOrder.phone})</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px', fontSize: '0.88rem' }}>
                <span style={{ color: '#6B7280' }}>Delivery Address:</span>
                <span style={{ maxWidth: '65%', textAlign: 'right', color: '#374151' }}>
                  {createdOrder.address} - {createdOrder.pincode}
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px', fontSize: '0.88rem' }}>
                <span style={{ color: '#6B7280' }}>Payment Mode:</span>
                <strong style={{ color: '#15803D' }}>{createdOrder.payment_method}</strong>
              </div>

              {createdOrder.payment_screenshot && (
                <div style={{ margin: '10px 0 6px', background: '#F0FDF4', border: '1px solid #BBF7D0', borderRadius: '8px', padding: '8px 12px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span style={{ fontSize: '0.8rem', color: '#166534', fontWeight: 600 }}>📸 Payment Proof Attached</span>
                  <a
                    href={createdOrder.payment_screenshot}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ fontSize: '0.75rem', color: '#15803D', fontWeight: 700, textDecoration: 'underline' }}
                  >
                    View Receipt
                  </a>
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px', fontSize: '0.88rem' }}>
                <span style={{ color: '#6B7280' }}>{t('deliveryCharge')}</span>
                <strong style={Number(createdOrder.delivery_fee) === 0 ? { color: '#166534' } : {}}>
                  {Number(createdOrder.delivery_fee) === 0 ? 'FREE (Above ₹2,000) 🎉' : `₹${Number(createdOrder.delivery_fee).toLocaleString('en-IN')}`}
                </strong>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', paddingTop: '8px', borderTop: '1px solid #E5E7EB', fontSize: '1.05rem' }}>
                <span style={{ fontWeight: 700 }}>{t('totalAmount')}</span>
                <strong style={{ color: '#8C2F1C' }}>₹{createdOrder.grand_total?.toLocaleString('en-IN')}</strong>
              </div>
            </div>

            {/* WhatsApp Confirmation Box */}
            <div style={{ background: '#F0FDF4', border: '1px solid #BBF7D0', borderRadius: '10px', padding: '12px 16px', marginBottom: '1.25rem', textAlign: 'left' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#166534', fontWeight: 700, fontSize: '0.9rem', marginBottom: '4px' }}>
                <span>💬 Continue your order on WhatsApp</span>
              </div>
              <p style={{ margin: 0, fontSize: '0.82rem', color: '#166534', lineHeight: 1.45 }}>
                Click below, then send the prepared order request to <strong>{BRAND_INFO.whatsappNumber}</strong>. Opening WhatsApp alone does not place or confirm the order. The kitchen will confirm availability, payment and delivery details with you.
              </p>
              {createdOrder.payment_screenshot && (
                <p style={{ margin: '6px 0 0', fontSize: '0.78rem', color: '#15803D', fontWeight: 600 }}>
                  ✓ Your payment receipt link is included in the message. You can also send the photo file directly in the chat!
                </p>
              )}
            </div>

            {/* Actions */}
            <div className="success-actions" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <a
                href={whatsappOrderUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-whatsapp-confirm"
                style={{
                  background: '#25D366',
                  color: '#FFFFFF',
                  fontWeight: 800,
                  fontSize: '0.95rem',
                  padding: '14px 20px',
                  borderRadius: '12px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px',
                  textDecoration: 'none',
                  boxShadow: '0 4px 14px rgba(37, 211, 102, 0.35)'
                }}
              >
                <span>📲 Send Order Request to WhatsApp ({BRAND_INFO.whatsappNumber})</span>
              </a>

              <button
                type="button"
                onClick={handleBackToStore}
                className="btn-return-home"
              >
                <span>Continue Shopping at Bramarambika</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // -------------------------------------------------------------
  // VIEW: MAIN CHECKOUT FORM
  // -------------------------------------------------------------
  return (
    <div className="checkout-page-wrapper">
      {/* 1. Sleek Modern Header */}
      <header className="checkout-header">
        <div className="checkout-header-inner">
          <div className="checkout-brand">
            <span className="checkout-brand-diya">🪔</span>
            <div className="checkout-brand-info">
              <div className="checkout-brand-title">Bramarambika Home Foods</div>
              <div className="checkout-brand-sub">{prepaid?'Review your order':'Review & send by WhatsApp'}</div>
            </div>
          </div>

          <div className="checkout-header-right">
            <div className="checkout-security-badge" title={prepaid?'Secure payment':'Continue your order on WhatsApp'}>
              <MessageCircle size={15} />
              <span>{prepaid?'Secure payment':'Order request'}</span>
            </div>

            <button type="button" onClick={handleBackToStore} className="checkout-back-link" title="Return to store">
              <ArrowLeft size={16} />
              <span>Back</span>
            </button>
          </div>
        </div>
      </header>

      {/* 2. Sleek Non-Wrapping Stepper */}
      <div className="checkout-stepper">
        <div className="step-item completed">
          <div className="step-bubble"><Check size={13} /></div>
          <span>Cart</span>
        </div>
        <div className="step-divider completed" />
        <div className="step-item active">
          <div className="step-bubble">2</div>
          <span>Checkout</span>
        </div>
        <div className="step-divider" />
        <div className="step-item">
          <div className="step-bubble">3</div>
          <span>Confirmation</span>
        </div>
      </div>



      {/* 3. Main Form Grid */}
      <main className="checkout-container">
        {/* Left Column: Form Details */}
        <form onSubmit={handlePlaceOrder} className="checkout-form-col">
          {/* Card 1: Contact Information */}
          <div className="checkout-card">
            <div className="checkout-card-header">
              <div className="card-header-icon"><User size={20} /></div>
              <div>
                <h3>{t('contactStep')}</h3>
                <p>The kitchen can use these details to follow up about your request.</p>
              </div>
            </div>

            <div className="checkout-form-grid">
              <div className={`form-field ${errors.name ? 'has-error' : ''}`}>
                <label htmlFor="field-name">{t('yourFullName')} <span className="required">*</span></label>
                <div className="form-input-wrap">
                  <User size={16} className="input-icon-left" />
                  <input
                    id="field-name"
                    type="text"
                    required
                    placeholder="e.g. Sravanthi Reddy"
                    value={formData.name}
                    onChange={(e) => handleInputChange('name', e.target.value)}
                  />
                </div>
                {errors.name && <span className="form-error-text">{errors.name}</span>}
              </div>

              <div className={`form-field ${errors.phone ? 'has-error' : ''}`}>
                <label htmlFor="field-phone">{t('phoneNumberLabel')} <span className="required">*</span></label>
                <div className="form-input-wrap">
                  <Phone size={16} className="input-icon-left" />
                  <input
                    id="field-phone"
                    type="tel"
                    required
                    maxLength={10}
                    placeholder="e.g. 9876543210"
                    value={formData.phone}
                    onChange={(e) => handleInputChange('phone', e.target.value)}
                  />
                </div>
                {errors.phone && <span className="form-error-text">{errors.phone}</span>}
              </div>
            </div>
          </div>

          {/* Card 2: Delivery Address */}
          <div className="checkout-card">
            <div className="checkout-card-header">
              <div className="card-header-icon"><MapPin size={20} /></div>
              <div>
                <h3>{t('deliveryStep')}</h3>
                <p>Share your address so the kitchen can confirm delivery availability and details.</p>
              </div>
            </div>

            <div className="checkout-form-grid">
              <div className={`form-field form-full ${errors.address ? 'has-error' : ''}`}>
                <label htmlFor="field-address">{t('streetLabel')} <span className="required">*</span></label>
                <div className="form-input-wrap">
                  <MapPin size={16} className="input-icon-left" />
                  <input
                    id="field-address"
                    type="text"
                    required
                    placeholder="e.g. Flat 302, Sri Lakshmi Nilayam, 5th Cross"
                    value={formData.address}
                    onChange={(e) => handleInputChange('address', e.target.value)}
                  />
                </div>
                {errors.address && <span className="form-error-text">{errors.address}</span>}
              </div>

              <div className={`form-field ${errors.city ? 'has-error' : ''}`}>
                <label htmlFor="field-city">{t('cityLabel')} <span className="required">*</span></label>
                <input
                  id="field-city"
                  type="text"
                  required
                  placeholder="e.g. Hyderabad, Vijayawada, Bangalore"
                  style={{ paddingLeft: '14px' }}
                  value={formData.city}
                  onChange={(e) => handleInputChange('city', e.target.value)}
                />
                {errors.city && <span className="form-error-text">{errors.city}</span>}
              </div>

              <div className="form-field">
                <label htmlFor="field-state">{t('stateLabel')}</label>
                <input id="field-state" type="text" autoComplete="address-level1"
                  value={formData.state} onChange={e => handleInputChange('state', e.target.value)} />
              </div>

              <div className={`form-field ${errors.pincode ? 'has-error' : ''}`}>
                <label htmlFor="field-pincode">{t('pincodeLabel')} <span className="required">*</span></label>
                <div className="form-input-wrap">
                  <input
                    id="field-pincode"
                    type="text"
                    required
                    maxLength={6}
                    placeholder="e.g. 500081"
                    style={{ paddingLeft: '14px' }}
                    value={formData.pincode}
                    onChange={(e) => handleInputChange('pincode', e.target.value.replace(/\D/g, ''))}
                  />
                </div>
                {errors.pincode && <span className="form-error-text">{errors.pincode}</span>}
              </div>
            </div>

            {/* Special Instructions */}
            <div className="form-field" style={{ marginTop: '1rem' }}>
              <label htmlFor="field-notes">{t('specialRequest')}</label>
              <textarea id="field-notes"
                rows={2}
                placeholder="e.g. Please wrap extra carefully for international luggage, or less spicy if possible..."
                value={formData.notes}
                onChange={(e) => handleInputChange('notes', e.target.value)}
              />
            </div>

            {/* Simple Doorstep Delivery Banner */}
            <div className="simple-delivery-badge-box">
              <div className="simple-delivery-badge-left">
                <Truck size={22} color="#8C2F1C" />
                <div>
                  <div className="simple-delivery-title">
                    {isFreeDelivery ? '🎉 FREE Doorstep Delivery Applied' : 'Doorstep Delivery Charge: ₹99'}
                  </div>
                  <div className="simple-delivery-sub">
                    {isFreeDelivery
                      ? 'Qualified for 100% FREE Delivery (Orders ₹2,000 & above) across India!'
                      : `Flat delivery charge across India. Add ₹${(FREE_DELIVERY_THRESHOLD - itemsSubtotal).toLocaleString('en-IN')} more to unlock FREE Delivery!`}
                  </div>
                </div>
              </div>
              <div className={`simple-delivery-pill ${isFreeDelivery ? 'free' : ''}`}>
                {isFreeDelivery ? 'FREE' : '₹99'}
              </div>
            </div>
          </div>

          {/* Card 3: Pay via UPI & Confirm Order */}
          <div className="checkout-card checkout-pay-card">
            <div className="checkout-card-header">
              <div className="card-header-icon" style={{ background: '#DCFCE7', color: '#15803D' }}>
                <CheckCircle2 size={20} />
              </div>
              <div>
                <h3 style={{ color: '#166534' }}>{t('paymentStep')}</h3>
                <p>{prepaid?'Pay securely with Razorpay after reviewing your total.':t('confirmBeforePay')}</p>
              </div>
            </div>

          </div>
        </form>

        {/* Right Column: Sticky Order Summary */}
        <aside className="checkout-summary-col">
          <div className="summary-card">
            <div className="summary-title">
              <span>Order Summary</span>
              <span className="summary-count-badge">
                {cartItems.reduce((acc, i) => acc + i.quantity, 0)} Items
              </span>
            </div>

            {/* Cart Items List */}
            <div className="summary-items-list">
              {cartItems.map((item, idx) => {
                const itemPrice = item.price || item.unitPrice || item.pricePerKg || 0;
                return (
                  <div key={`${item.id}-${item.variantId || idx}`} className="summary-item">
                    <img
                      src={item.image || 'https://res.cloudinary.com/z2iepqai/image/upload/v1792220635/bramarambika_foods/avakaya.jpg'}
                      alt={item.name}
                      className="summary-item-img"
                      onError={(e) => {
                        e.target.src = 'https://res.cloudinary.com/z2iepqai/image/upload/v1792220635/bramarambika_foods/avakaya.jpg';
                      }}
                    />
                    <div className="summary-item-info">
                      <div className="summary-item-name">{item.name}</div>
                      <div className="summary-item-variant">
                        <span>{item.variantLabel || '1 kg'}</span> • <span className="summary-item-qty">Qty: {item.quantity}</span>
                      </div>
                    </div>
                    <div className="summary-item-price">
                      ₹{(itemPrice * item.quantity).toLocaleString('en-IN')}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Price Calculations */}
            <div className="summary-pricing">
              <div className="pricing-line">
                <span>{t('itemsSubtotal')}</span>
                <strong>₹{itemsSubtotal.toLocaleString('en-IN')}</strong>
              </div>

              <div className="pricing-line">
                <span>{t('deliveryCharge')}</span>
                <strong>
                  {isFreeDelivery ? (
                    <span style={{ color: '#166534' }}>FREE (Above ₹2,000) 🎉</span>
                  ) : (
                    `₹${deliveryFee}`
                  )}
                </strong>
              </div>

              <div className="pricing-line total-line">
                <span>{t('totalAmount')}</span>
                <span>₹{grandTotal.toLocaleString('en-IN')}</span>
              </div>
              {!isFreeDelivery ? (
                <p className="checkout-delivery-note">
                  * Add ₹{(FREE_DELIVERY_THRESHOLD - itemsSubtotal).toLocaleString('en-IN')} more to unlock <strong>FREE Delivery</strong>.
                </p>
              ) : (
                <p className="checkout-delivery-note" style={{ color: '#166534', fontWeight: 600 }}>
                  ✓ FREE Delivery applied on this order.
                </p>
              )}
            </div>

            {/* Store navigation and ordering information */}
            <div className="summary-trust-grid">
              <div className="trust-badge-item">
                <PackageCheck size={14} className="trust-badge-icon" />
                <span>Product Details</span>
              </div>
              <div className="trust-badge-item">
                <ShieldCheck size={14} className="trust-badge-icon" />
                <span>Pack Options</span>
              </div>
              <div className="trust-badge-item">
                <ShoppingCart size={14} className="trust-badge-icon" />
                <span>Cart Summary</span>
              </div>
              <div className="trust-badge-item">
                <MessageCircle size={14} className="trust-badge-icon" />
                <span>{prepaid?'Online payment':'WhatsApp Request'}</span>
              </div>
            </div>

            {/* Validation Warning Notice if user clicks without filling address */}
            {formWarning && (
              <div role="alert" className="checkout-form-warning-banner">
                <AlertCircle size={18} className="warning-icon-shake" />
                <span>{formWarning}</span>
              </div>
            )}

            {/* Single Primary Submit Button */}
            <button
              type="button"
              onClick={handlePlaceOrder}
              disabled={submitting || prepaid===null}
              className="btn-place-order"
              style={{ background: '#15803D' }}
            >
              {submitting ? (
                <>
                  <Loader2 size={18} className="spin-icon" />
                  <span>{t('savingRequest')}</span>
                </>
              ) : (
                <>
                  <span>{prepaid?'Continue to payment':t('saveRequest')}</span>
                  <span>(₹{grandTotal.toLocaleString('en-IN')})</span>
                </>
              )}
            </button>

            <div style={{ textAlign: 'center', marginTop: '10px', fontSize: '0.74rem', color: '#166534', fontWeight: 600 }}>
              {prepaid?'Your receipt will appear here once payment is confirmed.':'Direct kitchen confirmation on +91 '+BRAND_INFO.whatsappNumber}
            </div>
          </div>
        </aside>
      </main>
    </div>
  );
}
