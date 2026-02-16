export interface Inventory {
  id: string;
  productId: string;
  quantity: number;
  reserved: number;
  available: number;
  reorderLevel: number;
  reorderQuantity: number;
  location: string;
  warehouseId: string;
  lastRestockedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface StockReservation {
  id: string;
  productId: string;
  orderId: string;
  quantity: number;
  expiresAt: Date;
  createdAt: Date;
}

export interface StockTransaction {
  id: string;
  productId: string;
  type: TransactionType;
  quantity: number;
  reference: string;
  referenceType: ReferenceType;
  notes: string;
  createdAt: Date;
}

export enum TransactionType {
  ADJUSTMENT = 'adjustment',
  RESTOCK = 'restock',
  SALE = 'sale',
  RETURN = 'return',
  TRANSFER = 'transfer',
  DAMAGE = 'damage',
  LOSS = 'loss',
  RESERVATION = 'reservation',
  RELEASE = 'release',
}

export enum ReferenceType {
  ORDER = 'order',
  PURCHASE_ORDER = 'purchase_order',
  TRANSFER = 'transfer',
  ADJUSTMENT = 'adjustment',
  MANUAL = 'manual',
}

export interface LowStockAlert {
  productId: string;
  productName: string;
  currentStock: number;
  reorderLevel: number;
  suggestedOrder: number;
}

export interface StockLevel {
  productId: string;
  productName: string;
  quantity: number;
  reserved: number;
  available: number;
  status: 'in_stock' | 'low_stock' | 'out_of_stock' | 'overstocked';
}
