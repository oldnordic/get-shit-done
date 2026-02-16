import { OrderRepository } from './OrderRepository';
import { PaymentService } from './PaymentService';
import { CartService } from '../cart/CartService';
import { ProductRepository } from '../product/ProductRepository';
import { NotificationService } from '../notification/NotificationService';
import { Order, OrderStatus, CheckoutDto, Address } from './Order';
import { CartCalculator } from '../cart/CartCalculator';
import { DiscountService } from '../cart/DiscountService';
import { ServiceResult } from '../product/ProductService';

export class CheckoutService {
  private orderRepository = new OrderRepository();
  private paymentService = new PaymentService();
  private cartService = new CartService();
  private productRepository = new ProductRepository();
  private notificationService = new NotificationService();
  private calculator = new CartCalculator();
  private discountService = new DiscountService();

  async checkout(dto: CheckoutDto): Promise<ServiceResult<Order>> {
    const cartResult = await this.cartService.getCart(dto.userId, dto.sessionId);
    if (!cartResult.success || !cartResult.data) {
      return { success: false, error: 'Cart not found or empty' };
    }

    const cart = cartResult.data;
    if (cart.items.length === 0) {
      return { success: false, error: 'Cart is empty' };
    }

    const validation = await this.validateInventory(cart.items);
    if (!validation.success) {
      return validation;
    }

    const addressValidation = this.validateAddresses(dto.shippingAddress, dto.billingAddress);
    if (!addressValidation.success) {
      return addressValidation;
    }

    let discount = 0;
    if (dto.discountCode) {
      const discountResult = await this.discountService.applyDiscount(dto.discountCode, cart.subtotal, dto.userId);
      discount = discountResult.amount;
    }

    const orderItems = this.createOrderItems(cart.items);
    const shippingCost = this.calculator.calculateShipping(cart.subtotal);
    const tax = this.calculator.calculateTax(cart.subtotal);
    const total = cart.subtotal + tax + shippingCost - discount;

    const paymentResult = await this.paymentService.authorize(
      total,
      dto.paymentMethod,
      dto.paymentDetails
    );

    if (!paymentResult.success) {
      return {
        success: false,
        error: paymentResult.error || 'Payment authorization failed',
      };
    }

    const captureResult = await this.paymentService.capture(paymentResult.transactionId!, total);
    const payment = captureResult.payment!;

    const orderData: Omit<Order, 'id' | 'orderNumber' | 'createdAt' | 'updatedAt'> = {
      userId: dto.userId,
      status: OrderStatus.CONFIRMED,
      items: orderItems,
      subtotal: cart.subtotal,
      tax,
      shipping: shippingCost,
      discount,
      total,
      currency: 'USD',
      shippingAddress: dto.shippingAddress,
      billingAddress: dto.billingAddress,
      payment,
      notes: dto.notes,
    };

    const order = await this.orderRepository.create(orderData);

    await this.reserveInventory(orderItems);
    await this.cartService.clearCart(dto.userId, dto.sessionId);

    await this.notificationService.sendOrderConfirmation(order);

    return { success: true, data: order };
  }

  async calculateOrderTotal(
    userId: string,
    sessionId: string | undefined,
    shippingAddress: Address,
    discountCode?: string
  ): Promise<ServiceResult<{
    subtotal: number;
    tax: number;
    shipping: number;
    discount: number;
    total: number;
  }>> {
    const cartResult = await this.cartService.getCart(userId, sessionId);
    if (!cartResult.success || !cartResult.data) {
      return { success: false, error: 'Cart not found' };
    }

    const cart = cartResult.data;
    const subtotal = cart.subtotal;
    const tax = this.calculator.calculateTax(subtotal);
    const shipping = this.calculator.calculateShipping(subtotal);

    let discount = 0;
    if (discountCode) {
      const discountResult = await this.discountService.applyDiscount(discountCode, subtotal, userId);
      discount = discountResult.amount;
    }

    const total = subtotal + tax + shipping - discount;

    return {
      success: true,
      data: {
        subtotal: this.calculator['round'](subtotal),
        tax: this.calculator['round'](tax),
        shipping: this.calculator['round'](shipping),
        discount: this.calculator['round'](discount),
        total: this.calculator['round'](total),
      },
    };
  }

  async validateInventory(items: any[]): Promise<ServiceResult> {
    for (const item of items) {
      const product = await this.productRepository.findById(item.productId);
      if (!product) {
        return { success: false, error: `Product ${item.productName} not found` };
      }

      if (!product.active) {
        return { success: false, error: `Product ${item.productName} is not available` };
      }

      if (product.available < item.quantity) {
        return {
          success: false,
          error: `Insufficient stock for ${item.productName}. Only ${product.available} available`,
        };
      }
    }

    return { success: true };
  }

  private validateAddresses(shipping: Address, billing: Address): ServiceResult {
    const requiredFields = ['firstName', 'lastName', 'addressLine1', 'city', 'state', 'postalCode', 'country', 'phone'];

    for (const field of requiredFields) {
      if (!shipping[field as keyof Address]) {
        return { success: false, error: `Missing required shipping field: ${field}` };
      }
      if (!billing[field as keyof Address]) {
        return { success: false, error: `Missing required billing field: ${field}` };
      }
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    const phoneRegex = /^[\d\s\-\+\(\)]+$/;

    if (!phoneRegex.test(shipping.phone)) {
      return { success: false, error: 'Invalid shipping phone number' };
    }

    if (!phoneRegex.test(billing.phone)) {
      return { success: false, error: 'Invalid billing phone number' };
    }

    return { success: true };
  }

  private createOrderItems(cartItems: any[]): any[] {
    return cartItems.map(item => ({
      productId: item.productId,
      productName: item.productName,
      productSku: item.productSku,
      productImage: item.productImage,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      totalPrice: item.totalPrice,
    }));
  }

  private async reserveInventory(items: any[]): Promise<void> {
    for (const item of items) {
      await this.productRepository.reserveStock(item.productId, item.quantity);
    }
  }
}

class NotificationService {
  async sendOrderConfirmation(order: Order): Promise<void> {
    console.log(`[Notification] Order confirmation sent for order ${order.orderNumber}`);
  }

  async sendShippingNotification(order: Order): Promise<void> {
    console.log(`[Notification] Shipping notification sent for order ${order.orderNumber}`);
  }

  async sendDeliveryNotification(order: Order): Promise<void> {
    console.log(`[Notification] Delivery notification sent for order ${order.orderNumber}`);
  }
}
