export interface Product {
  id: string;
  name: string;
  description: string;
  price: number;
  sku: string;
  categoryId: string;
  images: string[];
  stock: number;
  reserved: number;
  available: number;
  active: boolean;
  featured: boolean;
  attributes: Record<string, any>;
  tags: string[];
  weight: number;
  dimensions: {
    length: number;
    width: number;
    height: number;
  };
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateProductDto {
  name: string;
  description: string;
  price: number;
  sku: string;
  categoryId: string;
  images?: string[];
  stock?: number;
  active?: boolean;
  featured?: boolean;
  attributes?: Record<string, any>;
  tags?: string[];
  weight?: number;
  dimensions?: {
    length: number;
    width: number;
    height: number;
  };
}

export interface UpdateProductDto {
  name?: string;
  description?: string;
  price?: number;
  sku?: string;
  categoryId?: string;
  images?: string[];
  stock?: number;
  active?: boolean;
  featured?: boolean;
  attributes?: Record<string, any>;
  tags?: string[];
  weight?: number;
  dimensions?: {
    length: number;
    width: number;
    height: number;
  };
}

export interface ProductFilter {
  categoryId?: string;
  minPrice?: number;
  maxPrice?: number;
  inStock?: boolean;
  active?: boolean;
  featured?: boolean;
  tags?: string[];
  search?: string;
}

export interface ProductSearchResult {
  products: Product[];
  total: number;
  page: number;
  pageSize: number;
}

export interface StockAdjustment {
  productId: string;
  quantity: number;
  reason: string;
  referenceId?: string;
}
