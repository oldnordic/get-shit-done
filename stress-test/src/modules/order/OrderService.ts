import { OrderRepository } from './OrderRepository';
import { PaymentService } from './PaymentService';
import { ProductRepository } from '../product/ProductRepository';
import { NotificationService } from './CheckoutService';
import { Order, OrderStatus, CreateOrderDto, OrderSummary } from './Order';
import { CartService } from '../cart/CartService';
import { CartCalculator } from '../cart/CartCalculator';
import { DiscountService } from '../cart/DiscountService';
import { ServiceResult } from '../product/ProductService';

const notificationService = new NotificationService();

export class OrderService {
  private orderRepository = new OrderRepository();
  private paymentService = new PaymentService();
  private productRepository = new ProductRepository();
  private cartService = new CartService();
  private calculator = new CartCalculator();
  private discountService = new DiscountService();

  async createOrder(dto: CreateOrderDto): Promise<ServiceResult<Order>> {
    const cartResult = await this.cartService.getCart(dto.userId, undefined);
    if (!cartResult.success || !cartResult.data) {
      return { success: false, error: 'Cart not found or empty' };
    }

    const cart = cartResult.data;
    if (cart.items.length === 0) {
      return { success: false, error: 'Cart is empty' };
    }

    const orderItems = cart.items.map(item => ({
      productId: item.productId,
      productName: item.productName,
      productSku: item.productSku,
      productImage: item.productImage,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      totalPrice: item.totalPrice,
    }));

    const subtotal = cart.subtotal;
    const tax = this.calculator.calculateTax(subtotal);
    const shipping = this.calculator.calculateShipping(subtotal);

    let discount = 0;
    if (dto.discountCode) {
      const discountResult = await this.discountService.applyDiscount(dto.discountCode, subtotal, dto.userId);
      discount = discountResult.amount;
    }

    const total = subtotal + tax + shipping - discount;

    const paymentResult = await this.paymentService.authorize(total, dto.paymentMethod);

    if (!paymentResult.success) {
      return {
        success: false,
        error: paymentResult.error || 'Payment authorization failed',
      };
    }

    const orderData: Omit<Order, 'id' | 'orderNumber' | 'createdAt' | 'updatedAt'> = {
      userId: dto.userId,
      status: OrderStatus.CONFIRMED,
      items: orderItems,
      subtotal,
      tax,
      shipping,
      discount,
      total,
      currency: 'USD',
      shippingAddress: dto.shippingAddress,
      billingAddress: dto.billingAddress,
      payment: paymentResult.payment!,
      notes: dto.notes,
    };

    const order = await this.orderRepository.create(orderData);

    await this.cartService.clearCart(dto.userId);

    await notificationService.sendOrderConfirmation(order);

    return { success: true, data: order };
  }

  async getOrder(orderId: string): Promise<ServiceResult<Order>> {
    const order = await this.orderRepository.findById(orderId);
    if (!order) {
      return { success: false, error: 'Order not found' };
    }
    return { success: true, data: order };
  }

  async getOrderByOrderNumber(orderNumber: string): Promise<ServiceResult<Order>> {
    const order = await this.orderRepository.findByOrderNumber(orderNumber);
    if (!order) {
      return { success: false, error: 'Order not found' };
    }
    return { success: true, data: order };
  }

  async getUserOrders(userId: string, limit: number = 50, offset: number = 0): Promise<ServiceResult<Order[]>> {
    const orders = await this.orderRepository.findByUserId(userId, limit, offset);
    return { success: true, data: orders };
  }

  async getOrderHistory(userId: string): Promise<ServiceResult<OrderSummary[]>> {
    const orders = await this.orderRepository.findByUserId(userId);

    const summaries: OrderSummary[] = orders.map(order => ({
      orderNumber: order.orderNumber,
      status: order.status,
      total: order.total,
      createdAt: order.createdAt,
      itemCount: order.items.length,
    }));

    return { success: true, data: summaries };
  }

  async updateOrderStatus(orderId: string, status: OrderStatus): Promise<ServiceResult<Order>> {
    const order = await this.orderRepository.findById(orderId);
    if (!order) {
      return { success: false, error: 'Order not found' };
    }

    if (!this.isValidStatusTransition(order.status, status)) {
      return {
        success: false,
        error: `Cannot transition from ${order.status} to ${status}`,
      };
    }

    const updated = await this.orderRepository.updateStatus(orderId, status);
    if (!updated) {
      return { success: false, error: 'Failed to update order status' };
    }

    const updatedOrder = await this.orderRepository.findById(orderId);

    if (status === OrderStatus.SHIPPED) {
      await notificationService.sendShippingNotification(updatedOrder!);
    } else if (status === OrderStatus.DELIVERED) {
      await notificationService.sendDeliveryNotification(updatedOrder!);
    }

    return { success: true, data: updatedOrder! };
  }

  async cancelOrder(orderId: string, userId: string, reason?: string): Promise<ServiceResult<Order>> {
    const order = await this.orderRepository.findById(orderId);
    if (!order) {
      return { success: false, error: 'Order not found' };
    }

    if (order.userId !== userId) {
      return { success: false, error: 'Unauthorized' };
    }

    if (!this.canCancelOrder(order.status)) {
      return {
        success: false,
        error: `Cannot cancel order in ${order.status} status`,
      };
    }

    for (const item of order.items) {
      await this.productRepository.releaseReservedStock(item.productId, item.quantity);
    }

    if (order.payment.status === 'captured') {
      await this.paymentService.refund(order.payment.transactionId!, order.total, reason);
    }

    const updated = await this.orderRepository.updateStatus(orderId, OrderStatus.CANCELLED);

    await this.orderRepository.updatePaymentStatus(orderId, 'refunded');

    const updatedOrder = await this.orderRepository.findById(orderId);

    return { success: true, data: updatedOrder! };
  }

  async refundOrder(orderId: string, amount?: number, reason?: string): Promise<ServiceResult<Order>> {
    const order = await this.orderRepository.findById(orderId);
    if (!order) {
      return { success: false, error: 'Order not found' };
    }

    if (order.payment.status !== 'captured') {
      return { success: false, error: 'Payment not captured, cannot refund' };
    }

    if (order.status === OrderStatus.REFUNDED) {
      return { success: false, error: 'Order already refunded' };
    }

    const refundAmount = amount || order.total;

    if (refundAmount > order.total) {
      return { success: false, error: 'Refund amount cannot exceed order total' };
    }

    const refundResult = await this.paymentService.refund(
      order.payment.transactionId!,
      refundAmount,
      reason
    );

    if (!refundResult.success) {
      return { success: false, error: 'Refund failed' };
    }

    if (refundAmount === order.total) {
      await this.orderRepository.updateStatus(orderId, OrderStatus.REFUNDED);
      await this.orderRepository.updatePaymentStatus(orderId, 'refunded');
    } else {
      await this.orderRepository.updatePaymentStatus(orderId, 'partially_refunded');
    }

    const updatedOrder = await this.orderRepository.findById(orderId);

    return { success: true, data: updatedOrder! };
  }

  async getOrdersByStatus(status: OrderStatus, limit: number = 100, offset: number = 0): Promise<ServiceResult<Order[]>> {
    const orders = await this.orderRepository.findByStatus(status, limit, offset);
    return { success: true, data: orders };
  }

  async getOrderStatistics(): Promise<ServiceResult<{
    total: number;
    byStatus: Record<OrderStatus, number>;
    revenue: number;
  }>> {
    const total = await this.orderRepository.count();

    const byStatus: Record<OrderStatus, number> = {
      [OrderStatus.PENDING]: await this.orderRepository.countByStatus(OrderStatus.PENDING),
      [OrderStatus.CONFIRMED]: await this.orderRepository.countByStatus(OrderStatus.CONFIRMED),
      [OrderStatus.PROCESSING]: await this.orderRepository.countByStatus(OrderStatus.PROCESSING),
      [OrderStatus.SHIPPED]: await this.orderRepository.countByStatus(OrderStatus.SHIPPED),
      [OrderStatus.DELIVERED]: await this.orderRepository.countByStatus(OrderStatus.DELIVERED),
      [OrderStatus.CANCELLED]: await this.orderRepository.countByStatus(OrderStatus.CANCELLED),
      [OrderStatus.REFUNDED]: await this.orderRepository.countByStatus(OrderStatus.REFUNDED),
    };

    const revenue = await this.orderRepository.getRevenue();

    return {
      success: true,
      data: {
        total,
        byStatus,
        revenue,
      },
    };
  }

  private isValidStatusTransition(from: OrderStatus, to: OrderStatus): boolean {
    const transitions: Record<OrderStatus, OrderStatus[]> = {
      [OrderStatus.PENDING]: [OrderStatus.CONFIRMED, OrderStatus.CANCELLED],
      [OrderStatus.CONFIRMED]: [OrderStatus.PROCESSING, OrderStatus.CANCELLED],
      [OrderStatus.PROCESSING]: [OrderStatus.SHIPPED, OrderStatus.CANCELLED],
      [OrderStatus.SHIPPED]: [OrderStatus.DELIVERED],
      [OrderStatus.DELIVERED]: [OrderStatus.REFUNDED],
      [OrderStatus.CANCELLED]: [],
      [OrderStatus.REFUNDED]: [],
    };

    return transitions[from]?.includes(to) || false;
  }

  private canCancelOrder(status: OrderStatus): boolean {
    return [OrderStatus.PENDING, OrderStatus.CONFIRMED, OrderStatus.PROCESSING].includes(status);
  }
}
