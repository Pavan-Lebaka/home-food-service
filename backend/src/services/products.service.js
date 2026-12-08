import { database, readResult } from '../config/supabase.js';
import { INITIAL_PRODUCTS } from '../constants/initialProducts.js';
import { ApiError } from '../utils/ApiError.js';

class ProductsService {
  async getAllProducts({ category, inStock, search } = {}) {
    let query = database().from('products').select('*').order('created_at').order('id');
    if (category && category !== 'all') query = query.eq('category', category);
    if (inStock !== undefined) query = query.eq('in_stock', String(inStock) === 'true');
    const products = (await readResult(query)).map(this.mapDatabaseToProduct);
    const term = search?.trim().toLowerCase();
    return term ? products.filter(p => [p.name, p.teluguName].some(name => name?.toLowerCase().includes(term))) : products;
  }

  async getProductById(id) {
    const row = await readResult(database().from('products').select('*').eq('id', id).maybeSingle());
    if (!row) throw new ApiError(404, 'Product not found.');
    return this.mapDatabaseToProduct(row);
  }

  async createProduct(productData) {
    const newId = productData.id || 
      productData.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') + '-' + Date.now().toString(36);

    const pricePerKg = Number(productData.pricePerKg || productData.price || 499);

    const productRecord = {
      id: newId,
      name: productData.name,
      teluguName: productData.teluguName || productData.telugu_name || '',
      category: productData.category || 'veg-pickles',
      categoryLabel: productData.categoryLabel || productData.category_label || 'Veg Pickles',
      pricePerKg,
      unit: productData.unit || 'kg',
      tagline: productData.tagline || '',
      description: productData.description || '',
      image: productData.image || 'https://res.cloudinary.com/z2iepqai/image/upload/v1792220635/bramarambika_foods/avakaya.jpg',
      taste: productData.taste || 'Traditional Andhra Flavour',
      rating: Number(productData.rating) || 5.0,
      reviewCount: Number(productData.reviewCount) || 10,
      inStock: productData.inStock !== false && productData.in_stock !== false,
      ingredients: productData.ingredients || '',
      variantPrices: productData.variantPrices || {
        '250g': Math.round(pricePerKg * 0.25 + 5),
        '500g': Math.round(pricePerKg * 0.5),
        '1kg': pricePerKg,
        '2kg': Math.round(pricePerKg * 2 * 0.95)
      }
    };

    const row = await readResult(database().from('products').insert(this.mapProductToDatabase(productRecord)).select().single());
    return this.mapDatabaseToProduct(row);
  }

  async updateProduct(id, updates) {
    const fields = { name: 'name', teluguName: 'telugu_name', pricePerKg: 'price_per_kg', inStock: 'in_stock',
      badge: 'badge', description: 'description', tagline: 'tagline', image: 'image', ingredients: 'ingredients',
      taste: 'taste', category: 'category', categoryLabel: 'category_label', variantPrices: 'variant_prices' };
    const patch = {};
    for (const [key, column] of Object.entries(fields)) {
      if (updates[key] !== undefined) patch[column] = updates[key];
    }
    if (patch.price_per_kg !== undefined) {
      if (!(Number(patch.price_per_kg) > 0)) throw new ApiError(400, 'Enter a positive price.');
      const prices = patch.variant_prices || (await this.getProductById(id)).variantPrices;
      patch.variant_prices = { ...prices, '1kg': Number(patch.price_per_kg) };
    }
    const row = await readResult(database().from('products').update(patch).eq('id', id).select().maybeSingle());
    if (!row) throw new ApiError(404, 'Product not found.');
    return this.mapDatabaseToProduct(row);
  }

  async deleteProduct(id) {
    await readResult(database().from('products').delete().eq('id', id));
    return { success: true };
  }

  async seedProducts() {
    const rows = INITIAL_PRODUCTS.map(this.mapProductToDatabase);
    await readResult(database().from('products').upsert(rows, { onConflict: 'id', ignoreDuplicates: true }));
    return { success: true, count: rows.length };
  }

  mapDatabaseToProduct(row) {
    return {
      id: row.id,
      name: row.name,
      teluguName: row.telugu_name,
      category: row.category,
      categoryLabel: row.category_label || row.category,
      pricePerKg: Number(row.price_per_kg),
      unit: row.unit || 'kg',
      tagline: row.tagline || '',
      description: row.description || '',
      badge: row.badge || '',
      image: row.image,
      taste: row.taste || '',
      rating: Number(row.rating) || 5.0,
      reviewCount: Number(row.review_count) || 0,
      inStock: row.in_stock !== false,
      ingredients: row.ingredients || '',
      variantPrices: row.variant_prices || {}
    };
  }

  mapProductToDatabase(prod) {
    return {
      id: prod.id,
      name: prod.name,
      telugu_name: prod.teluguName || '',
      category: prod.category,
      category_label: prod.categoryLabel || prod.category,
      price_per_kg: Number(prod.pricePerKg),
      unit: prod.unit || 'kg',
      tagline: prod.tagline || '',
      description: prod.description || '',
      badge: prod.badge || '',
      image: prod.image,
      taste: prod.taste || '',
      rating: Number(prod.rating) || 5.0,
      review_count: Number(prod.reviewCount) || 0,
      in_stock: prod.inStock !== false,
      ingredients: prod.ingredients || '',
      variant_prices: prod.variantPrices || {}
    };
  }
}

export const productsService = new ProductsService();
