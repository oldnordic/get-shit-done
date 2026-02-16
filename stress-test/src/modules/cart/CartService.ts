import { CartRepository } from './CartRepository';
import { CartCalculator } from './CartCalculator';
import { DiscountService } from './DiscountService';
import { ProductRepository } from '../product/ProductRepository';
import { Cart, CartItem, AddItemDto, UpdateItemDto, CartSummary, MergeCartDto } from './Cart';
import { ServiceResult } from '../product/ProductService';

export class CartService {
  private cartRepository = new CartRepository();
  private calculator = new CartCalculator();
  private discountService = new DiscountService();
  private productRepository = new ProductRepository();

  async getCart(userId?: string, sessionId?: string): Promise<ServiceResult<Cart>> {
    let cart: Cart | null = null;

    if (userId) {
      cart = await this.cartRepository.findByUserId(userId);
    } else if (sessionId) {
      cart = await this.cartRepository.findBySessionId(sessionId);
    }

    if (!cart) {
      if (userId) {
        cart = await this.cartRepository.findOrCreateForUser(userId);
      } else if (sessionId) {
        cart = await this.cartRepository.findOrCreateForSession(sessionId);
      } else {
        return { success: false, error: 'Either userId or sessionId is required' };
      }
    }

    const items = await this.cartRepository.getItems(cart.id);
    const enrichedItems = await this.enrichCartItems(items);

    const summary = this.calculator.calculateCartSummary(enrichedItems);
    await this.cartRepository.updateTotals(cart.id, summary);

    cart.items = enrichedItems;
    cart.subtotal = summary.subtotal;
    cart.tax = summary.tax;
    cart.shipping = summary.shipping;
    cart.total = summary.total;

    return { success: true, data: cart };
  }

  async addItem(userId: string | undefined, sessionId: string | undefined, dto: AddItemDto): Promise<ServiceResult<Cart>> {
    if (dto.quantity <= 0) {
      return { success: false, error: 'Quantity must be greater than 0' };
    }

    const product = await this.productRepository.findById(dto.productId);
    if (!product) {
      return { success: false, error: 'Product not found' };
    }

    if (!product.active) {
      return { success: false, error: 'Product is not available' };
    }

    if (product.available < dto.quantity) {
      return { success: false, error: `Insufficient stock. Only ${product.available} available` };
    }

    let cart: Cart | null = null;

    if (userId) {
      cart = await this.cartRepository.findOrCreateForUser(userId);
    } else if (sessionId) {
      cart = await this.cartRepository.findOrCreateForSession(sessionId);
    } else {
      return { success: false, error: 'Either userId or sessionId is required' };
    }

    const existingItem = await this.cartRepository.getItemByProductId(cart.id, dto.productId);

    if (existingItem) {
      const newQuantity = existingItem.quantity + dto.quantity;
      if (product.available < newQuantity) {
        return { success: false, error: `Insufficient stock. Only ${product.available} available` };
      }
      await this.cartRepository.updateItemQuantity(cart.id, existingItem.id, newQuantity);
    } else {
      await this.cartRepository.addItem(cart.id, dto);
    }

    return this.getCart(userId, sessionId);
  }

  async updateItem(userId: string | undefined, sessionId: string | undefined, itemId: string, dto: UpdateItemDto): Promise<ServiceResult<Cart>> {
    if (dto.quantity <= 0) {
      return this.removeItem(userId, sessionId, itemId);
    }

    const cart = await this.getCart(userId, sessionId);
    if (!cart.success) {
      return cart;
    }

    const item = cart.data!.items.find(i => i.id === itemId);
    if (!item) {
      return { success: false, error: 'Item not found in cart' };
    }

    const product = await this.productRepository.findById(item.productId);
    if (product && product.available < dto.quantity) {
      return { success: false, error: `Insufficient stock. Only ${product.available} available` };
    }

    await this.cartRepository.updateItemQuantity(cart.data!.id, itemId, dto.quantity);

    return this.getCart(userId, sessionId);
  }

  async removeItem(userId: string | undefined, sessionId: string | undefined, itemId: string): Promise<ServiceResult<Cart>> {
    const cart = await this.getCart(userId, sessionId);
    if (!cart.success) {
      return cart;
    }

    const removed = await this.cartRepository.removeItem(cart.data!.id, itemId);
    if (!removed) {
      return { success: false, error: 'Item not found in cart' };
    }

    return this.getCart(userId, sessionId);
  }

  async clearCart(userId?: string, sessionId?: string): Promise<ServiceResult> {
    let cartId: string | undefined;

    if (userId) {
      const cart = await this.cartRepository.findByUserId(userId);
      if (cart) cartId = cart.id;
    } else if (sessionId) {
      const cart = await this.cartRepository.findBySessionId(sessionId);
      if (cart) cartId = cart.id;
    }

    if (!cartId) {
      return { success: false, error: 'Cart not found' };
    }

    const cleared = await this.cartRepository.clear(cartId);
    if (!cleared) {
      return { success: false, error: 'Failed to clear cart' };
    }

    return { success: true };
  }

  async mergeGuestCart(dto: MergeCartDto): Promise<ServiceResult<Cart>> {
    const mergedCart = await this.cartRepository.mergeGuestCart(dto.guestSessionId, dto.userId);

    if (!mergedCart) {
      return { success: false, error: 'Failed to merge cart' };
    }

    const items = await this.cartRepository.getItems(mergedCart.id);
    const enrichedItems = await this.enrichCartItems(items);
    const summary = this.calculator.calculateCartSummary(enrichedItems);

    await this.cartRepository.updateTotals(mergedCart.id, summary);

    mergedCart.items = enrichedItems;
    mergedCart.subtotal = summary.subtotal;
    mergedCart.tax = summary.tax;
    mergedCart.shipping = summary.shipping;
    mergedCart.total = summary.total;

    return { success: true, data: mergedCart };
  }

  async getSummary(userId?: string, sessionId?: string, discountCode?: string): Promise<ServiceResult<CartSummary>> {
    const cartResult = await this.getCart(userId, sessionId);
    if (!cartResult.success) {
      return { success: false, error: cartResult.error };
    }

    const cart = cartResult.data!;
    let summary: CartSummary = {
      itemCount: cart.items.reduce((sum, item) => sum + item.quantity, 0),
      subtotal: cart.subtotal,
      tax: cart.tax,
      shipping: cart.shipping,
      total: cart.total,
      currency: cart.currency,
    };

    if (discountCode) {
      const discount = await this.discountService.applyDiscount(
        discountCode,
        summary.subtotal,
        userId
      );

      if (discount.amount > 0) {
        summary.total = Math.max(0, summary.total - discount.amount);
      }
    }

    return { success: true, data: summary };
  }

  async applyDiscount(userId: string, discountCode: string): Promise<ServiceResult<CartSummary>> {
    const application = await this.discountService.applyDiscount(
      discountCode,
      0,
      userId
    );

    if (application.amount === 0 && application.type !== 'shipping') {
      return { success: false, error: application.message };
    }

    return this.getSummary(userId, undefined, discountCode);
  }

  async validateDiscountCode(code: string): Promise<ServiceResult<any>> {
    const validation = await this.discountService.validateCode(code);

    if (validation && validation.type !== 'none') {
      return { success: false, error: validation.message };
    }

    return { success: true, data: { valid: true, message: 'Discount code is valid' } };
  }

  async reserveStock(userId?: string, sessionId?: string): Promise<ServiceResult<Record<string, number>>> {
    const cartResult = await this.getCart(userId, sessionId);
    if (!cartResult.success) {
      return { success: false, error: cartResult.error };
    }

    const cart = cartResult.data!;
    const reservations: Record<string, number> = {};

    for (const item of cart.items) {
      const reserved = await this.productRepository.reserveStock(item.productId, item.quantity);
      if (!reserved) {
        return { success: false, error: `Failed to reserve stock for ${item.productName}` };
      }
      reservations[item.productId] = item.quantity;
    }

    return { success: true, data: reservations };
  }

  async releaseReservedStock(reservations: Record<string, number>): Promise<ServiceResult> {
    for (const [productId, quantity] of Object.entries(reservations)) {
      await this.productRepository.releaseReservedStock(productId, quantity);
    }
    return { success: true };
  }

  async getShippingMethods(subtotal: number, country: string = 'US'): Promise<ServiceResult<any[]>> {
    const methods = this.calculator.estimateShipping(subtotal, country);
    return { success: true, data: methods };
  }

  async getTaxRate(country: string = 'US', state?: string): Promise<ServiceResult<number>> {
    const rate = this.calculator.getTaxRate(country, state);
    return { success: true, data: rate };
  }

  private async enrichCartItems(items: any[]): Promise<CartItem[]> {
    const enriched: CartItem[] = [];

    for (const item of items) {
      const product = await this.productRepository.findById(item.productId);

      if (product) {
        const totalPrice = this.calculator.calculateItemTotal(product.price, item.quantity);

        enriched.push({
          id: item.id,
          productId: product.id,
          productName: product.name,
          productSku: product.sku,
          productImage: product.images[0] || null,
          quantity: item.quantity,
          unitPrice: product.price,
          totalPrice,
          addedAt: new Date(item.addedAt),
        });
      } else {
        enriched.push({
          id: item.id,
          productId: item.productId,
          productName: 'Unknown Product',
          productSku: '',
          productImage: null,
          quantity: item.quantity,
          unitPrice: 0,
          totalPrice: 0,
          addedAt: new Date(item.addedAt),
        });
      }
    }

    return enriched;
  }
}
