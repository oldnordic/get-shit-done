import { InventoryRepository } from './InventoryRepository';
import { ProductRepository } from '../product/ProductRepository';
import {
  Inventory,
  StockReservation,
  StockTransaction,
  TransactionType,
  ReferenceType,
  LowStockAlert,
  StockLevel,
} from './Inventory';
import { ServiceResult } from '../product/ProductService';

export class InventoryService {
  private inventoryRepository = new InventoryRepository();
  private productRepository = new ProductRepository();

  async getInventory(productId: string): Promise<ServiceResult<Inventory>> {
    const inventory = await this.inventoryRepository.findByProductId(productId);

    if (!inventory) {
      return { success: false, error: 'Inventory not found for product' };
    }

    return { success: true, data: inventory };
  }

  async createInventory(productId: string, initialQuantity: number = 0): Promise<ServiceResult<Inventory>> {
    const product = await this.productRepository.findById(productId);
    if (!product) {
      return { success: false, error: 'Product not found' };
    }

    const existing = await this.inventoryRepository.findByProductId(productId);
    if (existing) {
      return { success: false, error: 'Inventory already exists for product' };
    }

    const inventory = await this.inventoryRepository.create({
      productId,
      quantity: initialQuantity,
      reserved: 0,
      available: initialQuantity,
      reorderLevel: 10,
      reorderQuantity: 50,
      location: 'DEFAULT',
      warehouseId: 'WH001',
      lastRestockedAt: initialQuantity > 0 ? new Date() : null,
    });

    if (initialQuantity > 0) {
      await this.inventoryRepository.logTransaction({
        productId,
        type: TransactionType.RESTOCK,
        quantity: initialQuantity,
        reference: 'INITIAL_STOCK',
        referenceType: ReferenceType.ADJUSTMENT,
        notes: 'Initial inventory setup',
      });
    }

    return { success: true, data: inventory };
  }

  async adjustStock(
    productId: string,
    quantity: number,
    reason: string,
    reference?: string
  ): Promise<ServiceResult<Inventory>> {
    const inventory = await this.inventoryRepository.findByProductId(productId);

    if (!inventory) {
      return { success: false, error: 'Inventory not found for product' };
    }

    const newQuantity = inventory.quantity + quantity;

    if (newQuantity < 0) {
      return { success: false, error: 'Insufficient stock for adjustment' };
    }

    await this.inventoryRepository.adjustQuantity(inventory.id, quantity);

    const transactionType = quantity > 0 ? TransactionType.RESTOCK : TransactionType.ADJUSTMENT;

    await this.inventoryRepository.logTransaction({
      productId,
      type: transactionType,
      quantity: Math.abs(quantity),
      reference: reference || 'ADJUSTMENT',
      referenceType: ReferenceType.ADJUSTMENT,
      notes: reason,
    });

    const updated = await this.inventoryRepository.findById(inventory.id);

    if (quantity > 0) {
      await this.inventoryRepository.update(inventory.id, { lastRestockedAt: new Date() });
      updated!.lastRestockedAt = new Date();
    }

    return { success: true, data: updated! };
  }

  async reserveStock(
    productId: string,
    orderId: string,
    quantity: number,
    expiresAt: Date
  ): Promise<ServiceResult<StockReservation>> {
    const inventory = await this.inventoryRepository.findByProductId(productId);

    if (!inventory) {
      return { success: false, error: 'Inventory not found for product' };
    }

    if (inventory.available < quantity) {
      return {
        success: false,
        error: `Insufficient stock. Only ${inventory.available} available`,
      };
    }

    const reserved = await this.inventoryRepository.reserveStock(productId, quantity);

    if (!reserved) {
      return { success: false, error: 'Failed to reserve stock' };
    }

    const reservation = await this.inventoryRepository.createReservation({
      productId,
      orderId,
      quantity,
      expiresAt,
    });

    await this.inventoryRepository.logTransaction({
      productId,
      type: TransactionType.RESERVATION,
      quantity,
      reference: orderId,
      referenceType: ReferenceType.ORDER,
      notes: `Stock reserved for order ${orderId}`,
    });

    return { success: true, data: reservation };
  }

  async releaseReservation(reservationId: string): Promise<ServiceResult> {
    const reservations = await this.inventoryRepository.getReservationByOrderId(
      reservationId
    );

    if (reservations.length === 0) {
      return { success: false, error: 'Reservation not found' };
    }

    for (const reservation of reservations) {
      await this.inventoryRepository.releaseReservedStock(
        reservation.productId,
        reservation.quantity
      );

      await this.inventoryRepository.deleteReservation(reservation.id);

      await this.inventoryRepository.logTransaction({
        productId: reservation.productId,
        type: TransactionType.RELEASE,
        quantity: reservation.quantity,
        reference: reservation.orderId,
        referenceType: ReferenceType.ORDER,
        notes: 'Stock reservation released',
      });
    }

    return { success: true };
  }

  async confirmSale(
    productId: string,
    orderId: string,
    quantity: number
  ): Promise<ServiceResult<Inventory>> {
    const inventory = await this.inventoryRepository.findByProductId(productId);

    if (!inventory) {
      return { success: false, error: 'Inventory not found for product' };
    }

    if (inventory.reserved < quantity) {
      return { success: false, error: 'Insufficient reserved stock' };
    }

    await this.inventoryRepository.adjustQuantity(inventory.id, -quantity);

    const reserved = await this.inventoryRepository.getReservationByOrderId(orderId);
    for (const res of reserved) {
      await this.inventoryRepository.deleteReservation(res.id);
    }

    await this.inventoryRepository.logTransaction({
      productId,
      type: TransactionType.SALE,
      quantity,
      reference: orderId,
      referenceType: ReferenceType.ORDER,
      notes: `Sale confirmed for order ${orderId}`,
    });

    const updated = await this.inventoryRepository.findById(inventory.id);

    return { success: true, data: updated! };
  }

  async processReturn(
    productId: string,
    orderId: string,
    quantity: number,
    reason: string
  ): Promise<ServiceResult<Inventory>> {
    const inventory = await this.inventoryRepository.findByProductId(productId);

    if (!inventory) {
      return { success: false, error: 'Inventory not found for product' };
    }

    await this.inventoryRepository.adjustQuantity(inventory.id, quantity);

    await this.inventoryRepository.logTransaction({
      productId,
      type: TransactionType.RETURN,
      quantity,
      reference: orderId,
      referenceType: ReferenceType.ORDER,
      notes: `Product return: ${reason}`,
    });

    const updated = await this.inventoryRepository.findById(inventory.id);

    return { success: true, data: updated! };
  }

  async transferStock(
    productId: string,
    fromLocation: string,
    toLocation: string,
    quantity: number
  ): Promise<ServiceResult> {
    const inventory = await this.inventoryRepository.findByProductId(productId);

    if (!inventory) {
      return { success: false, error: 'Inventory not found for product' };
    }

    if (inventory.quantity < quantity) {
      return { success: false, error: 'Insufficient stock for transfer' };
    }

    await this.inventoryRepository.logTransaction({
      productId,
      type: TransactionType.TRANSFER,
      quantity,
      reference: `${fromLocation}->${toLocation}`,
      referenceType: ReferenceType.TRANSFER,
      notes: `Stock transfer from ${fromLocation} to ${toLocation}`,
    });

    return { success: true };
  }

  async checkAvailability(productId: string): Promise<ServiceResult<StockLevel>> {
    const inventory = await this.inventoryRepository.findByProductId(productId);

    if (!inventory) {
      return { success: false, error: 'Inventory not found for product' };
    }

    const product = await this.productRepository.findById(productId);

    let status: 'in_stock' | 'low_stock' | 'out_of_stock' | 'overstocked';

    if (inventory.available === 0) {
      status = 'out_of_stock';
    } else if (inventory.available <= inventory.reorderLevel) {
      status = 'low_stock';
    } else if (inventory.quantity > inventory.reorderLevel * 5) {
      status = 'overstocked';
    } else {
      status = 'in_stock';
    }

    const stockLevel: StockLevel = {
      productId: inventory.productId,
      productName: product?.name || 'Unknown',
      quantity: inventory.quantity,
      reserved: inventory.reserved,
      available: inventory.available,
      status,
    };

    return { success: true, data: stockLevel };
  }

  async getLowStockAlerts(): Promise<ServiceResult<LowStockAlert[]>> {
    const lowStockItems = await this.inventoryRepository.getLowStockProducts();

    const alerts: LowStockAlert[] = [];

    for (const item of lowStockItems) {
      const product = await this.productRepository.findById(item.productId);

      alerts.push({
        productId: item.productId,
        productName: product?.name || 'Unknown',
        currentStock: item.available,
        reorderLevel: item.reorderLevel,
        suggestedOrder: item.reorderQuantity,
      });
    }

    return { success: true, data: alerts };
  }

  async getAllStockLevels(): Promise<ServiceResult<StockLevel[]>> {
    const inventoryItems = await this.inventoryRepository.findAll(1000, 0);
    const stockLevels: StockLevel[] = [];

    for (const inventory of inventoryItems) {
      const product = await this.productRepository.findById(inventory.productId);

      let status: 'in_stock' | 'low_stock' | 'out_of_stock' | 'overstocked';

      if (inventory.available === 0) {
        status = 'out_of_stock';
      } else if (inventory.available <= inventory.reorderLevel) {
        status = 'low_stock';
      } else if (inventory.quantity > inventory.reorderLevel * 5) {
        status = 'overstocked';
      } else {
        status = 'in_stock';
      }

      stockLevels.push({
        productId: inventory.productId,
        productName: product?.name || 'Unknown',
        quantity: inventory.quantity,
        reserved: inventory.reserved,
        available: inventory.available,
        status,
      });
    }

    return { success: true, data: stockLevels };
  }

  async getTransactions(productId?: string, limit: number = 100): Promise<ServiceResult<StockTransaction[]>> {
    const transactions = await this.inventoryRepository.getTransactions(productId, limit);
    return { success: true, data: transactions };
  }

  async cleanExpiredReservations(): Promise<ServiceResult<number>> {
    const expired = await this.inventoryRepository.getExpiredReservations();
    let cleaned = 0;

    for (const reservation of expired) {
      await this.inventoryRepository.releaseReservedStock(
        reservation.productId,
        reservation.quantity
      );
      await this.inventoryRepository.deleteReservation(reservation.id);
      cleaned++;
    }

    return { success: true, data: cleaned };
  }
}
