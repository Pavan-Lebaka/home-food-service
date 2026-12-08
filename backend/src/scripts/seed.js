import { productsService } from '../services/products.service.js';

const { count } = await productsService.seedProducts();
console.log(`Checked ${count} default catalog products. Existing products were preserved.`);
