import React from 'react';
import { Button } from '../common/Button';

export interface Product {
  id: string;
  name: string;
  price: number;
  image: string;
  available: number;
  rating?: number;
}

export interface ProductCardProps {
  product: Product;
  onAddToCart?: (productId: string) => void;
  onViewDetails?: (productId: string) => void;
  loading?: boolean;
}

export const ProductCard: React.FC<ProductCardProps> = ({
  product,
  onAddToCart,
  onViewDetails,
  loading = false,
}) => {
  const { id, name, price, image, available, rating } = product;

  return (
    <div className="bg-white rounded-lg shadow-md overflow-hidden hover:shadow-lg transition-shadow duration-200">
      <div className="relative">
        <img
          src={image || '/placeholder-product.jpg'}
          alt={name}
          className="w-full h-48 object-cover cursor-pointer"
          onClick={() => onViewDetails?.(id)}
        />
        {available === 0 && (
          <div className="absolute top-2 right-2 bg-red-500 text-white px-2 py-1 rounded text-xs font-semibold">
            Out of Stock
          </div>
        )}
        {rating && (
          <div className="absolute top-2 left-2 bg-white bg-opacity-90 px-2 py-1 rounded text-xs font-semibold flex items-center">
            <svg className="w-4 h-4 text-yellow-400 fill-current" viewBox="0 0 20 20">
              <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
            </svg>
            <span className="ml-1">{rating}</span>
          </div>
        )}
      </div>

      <div className="p-4">
        <h3
          className="text-lg font-semibold text-gray-900 truncate cursor-pointer hover:text-blue-600"
          onClick={() => onViewDetails?.(id)}
        >
          {name}
        </h3>

        <div className="mt-2 flex items-center justify-between">
          <span className="text-2xl font-bold text-gray-900">
            ${price.toFixed(2)}
          </span>
          <span className="text-sm text-gray-500">
            {available} available
          </span>
        </div>

        <div className="mt-4 flex gap-2">
          <Button
            variant="primary"
            size="sm"
            fullWidth
            onClick={() => onAddToCart?.(id)}
            disabled={available === 0 || loading}
            loading={loading}
          >
            Add to Cart
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => onViewDetails?.(id)}
          >
            Details
          </Button>
        </div>
      </div>
    </div>
  );
};

export default ProductCard;
