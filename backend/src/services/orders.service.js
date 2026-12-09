import { createHash, randomUUID } from 'node:crypto';
import { database, readResult } from '../config/supabase.js';
import { productsService } from './products.service.js';
import { ApiError } from '../utils/ApiError.js';

const packWeights = { '250g': 0.25, '500g': 0.5, '1kg': 1, '2kg': 2 };
const packNames = { '250g': '250 g', '500g': '1/2 kg', '1kg': '1 kg', '2kg': '2 kg' };

function replay(existing, fingerprint) {
  if (!existing || existing.request_hash !== fingerprint) {
    throw new ApiError(409, 'This order reference already belongs to a different request.');
  }
  return existing;
}

class OrdersService {
  async createOrder(input, method = 'WHATSAPP_UPI') {
    const id = input.request_id || randomUUID();
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
      throw new ApiError(400, 'Invalid request reference.');
    }
    const details = {};
    for (const key of ['customer_name', 'phone', 'address', 'pincode', 'notes']) {
      details[key] = typeof input[key] === 'string' ? input[key].trim() : '';
    }
    if (!details.customer_name || !details.address || !/^\d{6}$/.test(details.pincode) ||
        !/^(?:\+?91[ -]?)?\d{10}$/.test(details.phone)) {
      throw new ApiError(400, 'Check the name, address, mobile number and PIN code.');
    }
    if (!Array.isArray(input.items) || !input.items.length || input.items.length > 200) {
      throw new ApiError(400, 'Choose at least one product.');
    }
    const requested = input.items.map(item => {
      const pack = String(item?.variantId || item?.variant || '').replaceAll(' ', '').replace('1/2kg', '500g');
      if (!Object.hasOwn(packWeights, pack) || typeof item?.id !== 'string' ||
          !Number.isSafeInteger(item.quantity) || item.quantity < 1 || item.quantity > 999) {
        throw new ApiError(400, 'Invalid pack or quantity.');
      }
      return { id: item.id, pack, quantity: item.quantity };
    });
    const fingerprint = createHash('sha256').update(JSON.stringify([details, requested, Number(input.grand_total), ...(method === 'RAZORPAY' ? [method] : [])])).digest('hex');
    const orders = () => database().from('orders');
    const lookup = () => readResult(orders().select('*').eq('id', id).maybeSingle());
    const existing = await lookup();
    if (existing) return replay(existing, fingerprint);

    const catalogue = await productsService.getAllProducts();
    const items = requested.map(({ id, pack, quantity }) => {
      const product = catalogue.find(row => row.id === id);
      if (!product?.inStock) throw new ApiError(409, 'A selected product is unavailable. Please review your cart.');
      const price = Number(product.variantPrices?.[pack] ?? Math.round(product.pricePerKg * packWeights[pack]));
      if (!Number.isFinite(price) || price <= 0) throw new ApiError(409, 'A pack price is unavailable.');
      return { id, name: product.name, teluguName: product.teluguName, variant: packNames[pack],
        quantity, price, unitPrice: price, itemTotal: quantity * price, image: product.image };
    });
    const subtotal = items.reduce((sum, item) => sum + item.itemTotal, 0);
    const delivery_fee = subtotal >= 2000 ? 0 : 99;
    const grand_total = subtotal + delivery_fee;
    if (Number(input.grand_total) !== grand_total) throw new ApiError(409, 'Prices have changed. Refresh the menu and update your cart.');
    const payload = { id, ...details, items, subtotal, delivery_fee, grand_total, request_hash: fingerprint,
      status: method === 'RAZORPAY' ? 'Awaiting payment' : 'New', payment_status: 'Pending', payment_method: method };
    const result = await orders().insert(payload).select('*').single();
    if (result.error?.code === '23505') return replay(await lookup(), fingerprint);
    return readResult(result);
  }

  async getAllOrders({ limit = 50, offset = 0, status, search } = {}) {
    if (!Number.isInteger(limit) || limit < 1 || limit > 500 || !Number.isInteger(offset) || offset < 0) {
      throw new ApiError(400, 'Invalid page size or offset.');
    }
    let query = database().from('orders').select('*').order('created_at', { ascending: false }).order('id');
    if (status && status !== 'All') query = query.eq('status', status);
    if (search?.trim()) {
      const value = search.trim().replaceAll('\\', '\\\\').replaceAll('"', '\\"');
      const pattern = `"*${value}*"`;
      query = query.or(['customer_name', 'phone', 'pincode'].map(field => `${field}.ilike.${pattern}`).join(','));
    }
    return readResult(query.range(offset, offset + limit - 1));
  }

  async getOrderById(id) {
    const order = await readResult(database().from('orders').select('*').eq('id', id).maybeSingle());
    if (!order) throw new ApiError(404, 'Order not found.');
    return order;
  }

  async updateOrder(id, changes) {
    const current = await this.getOrderById(id);
    if (current.payment_method === 'RAZORPAY' && (changes.payment_status !== undefined ||
        (changes.status !== undefined && current.payment_status !== 'Paid'))) {
      throw new ApiError(409, 'Gateway payment confirmation is required.');
    }
    const updates = {};
    for (const key of ['status', 'payment_status', 'courier_name', 'tracking_number', 'notes', 'archived']) {
      if (changes[key] !== undefined) updates[key] = changes[key];
    }
    if (!Object.keys(updates).length) throw new ApiError(400, 'No valid order changes.');
    let query = database().from('orders').update(updates).eq('id', id);
    if (current.payment_method === 'RAZORPAY' && updates.status !== undefined) {
      query = query.eq('payment_status', 'Paid');
    }
    const order = await readResult(query.select('*').maybeSingle());
    if (!order) throw new ApiError(404, 'Order not found.');
    return order;
  }

  async getOrderStats() {
    const rows = await readResult(database().rpc('kitchen_order_stats'));
    return rows;
  }
}
export const ordersService = new OrdersService();
