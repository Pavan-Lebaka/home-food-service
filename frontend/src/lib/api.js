

const rawBackendUrl = import.meta.env.VITE_BACKEND_URL || import.meta.env.VITE_API_URL || 'http://localhost:5000/api';
export const BACKEND_URL = rawBackendUrl.replace(/\/+$/, '');

async function fetchWithTimeout(url, options = {}, timeoutMs = 75000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Fetch all live products from Backend API
 */
export async function fetchProductsApi(filters = {}) {
  try {
    const params = new URLSearchParams();
    if (filters.category && filters.category !== 'all') params.append('category', filters.category);
    if (filters.inStock !== undefined && filters.inStock !== null) params.append('inStock', filters.inStock);
    if (filters.search) params.append('search', filters.search);

    const response = await fetchWithTimeout(`${BACKEND_URL}/products?${params.toString()}`);
    if (response.ok) {
      const result = await response.json();
      if (result.success && Array.isArray(result.data)) {
        return result.data;
      }
    }
  } catch (err) {
    console.warn('[API] Backend unreachable, serving local fallback:', err);
  }
  return null;
}

/**
 * Create a new customer order
 */
export async function createOrderApi(orderData) {
  const response = await fetchWithTimeout(`${BACKEND_URL}/orders`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(orderData)
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result?.success || !result.data?.id) {
    const error = new Error(result?.message || 'Could not save your request.');
    error.status = response.status;
    throw error;
  }
  return result.data;
}

export async function paymentApi(path, body) {
  const response = await fetchWithTimeout(BACKEND_URL + '/payments/' + path, body ? {
    method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify(body)
  } : {});
  if (!response.ok) throw new Error('Payment service is unavailable. Please try again.');
  return response.json();
}
