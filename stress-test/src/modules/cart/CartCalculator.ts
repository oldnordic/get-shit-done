import { CartItem, CartSummary } from './Cart';

export interface TaxRate {
  country: string;
  state?: string;
  rate: number;
}

export interface ShippingRate {
  method: string;
  baseRate: number;
  freeThreshold: number;
}

export class CartCalculator {
  private static readonly DEFAULT_TAX_RATE = 0.08;
  private static readonly DEFAULT_SHIPPING_RATE = 9.99;
  private static readonly FREE_SHIPPING_THRESHOLD = 100;

  private taxRates: TaxRate[] = [
    { country: 'US', state: 'CA', rate: 0.0725 },
    { country: 'US', state: 'NY', rate: 0.08875 },
    { country: 'US', state: 'TX', rate: 0.0625 },
    { country: 'US', rate: 0.0 },
    { country: 'UK', rate: 0.2 },
    { country: 'DE', rate: 0.19 },
    { country: 'FR', rate: 0.2 },
  ];

  private shippingRates: ShippingRate[] = [
    { method: 'standard', baseRate: 9.99, freeThreshold: 100 },
    { method: 'express', baseRate: 19.99, freeThreshold: 150 },
    { method: 'overnight', baseRate: 39.99, freeThreshold: 200 },
  ];

  calculateSubtotal(items: CartItem[]): number {
    return items.reduce((sum, item) => sum + item.totalPrice, 0);
  }

  calculateTax(subtotal: number, country: string = 'US', state?: string): number {
    const taxRate = this.getTaxRate(country, state);
    return subtotal * taxRate;
  }

  calculateShipping(
    subtotal: number,
    method: string = 'standard',
    country: string = 'US'
  ): number {
    const shippingRate = this.shippingRates.find(r => r.method === method);
    if (!shippingRate) {
      return CartCalculator.DEFAULT_SHIPPING_RATE;
    }

    if (subtotal >= shippingRate.freeThreshold) {
      return 0;
    }

    return shippingRate.baseRate;
  }

  calculateTotal(subtotal: number, tax: number, shipping: number): number {
    return subtotal + tax + shipping;
  }

  calculateCartSummary(
    items: CartItem[],
    country: string = 'US',
    state?: string,
    shippingMethod: string = 'standard'
  ): CartSummary {
    const subtotal = this.calculateSubtotal(items);
    const tax = this.calculateTax(subtotal, country, state);
    const shipping = this.calculateShipping(subtotal, shippingMethod, country);
    const total = this.calculateTotal(subtotal, tax, shipping);
    const itemCount = items.reduce((sum, item) => sum + item.quantity, 0);

    return {
      itemCount,
      subtotal: this.round(subtotal),
      tax: this.round(tax),
      shipping: this.round(shipping),
      total: this.round(total),
      currency: 'USD',
    };
  }

  calculateItemTotal(unitPrice: number, quantity: number): number {
    return this.round(unitPrice * quantity);
  }

  calculateDiscount(subtotal: number, discountCode: string): { amount: number; percentage: number } {
    const discounts: Record<string, number> = {
      SAVE10: 0.1,
      SAVE20: 0.2,
      WELCOME: 0.15,
      SUMMER: 0.25,
    };

    const percentage = discounts[discountCode.toUpperCase()] || 0;
    const amount = subtotal * percentage;

    return {
      amount: this.round(amount),
      percentage: Math.round(percentage * 100),
    };
  }

  validateDiscountCode(discountCode: string): boolean {
    const validCodes = ['SAVE10', 'SAVE20', 'WELCOME', 'SUMMER'];
    return validCodes.includes(discountCode.toUpperCase());
  }

  getTaxRate(country: string, state?: string): number {
    let taxRate = CartCalculator.DEFAULT_TAX_RATE;

    if (state) {
      const stateRate = this.taxRates.find(
        r => r.country === country && r.state === state
      );
      if (stateRate) {
        taxRate = stateRate.rate;
      }
    } else {
      const countryRate = this.taxRates.find(r => r.country === country && !r.state);
      if (countryRate) {
        taxRate = countryRate.rate;
      }
    }

    return taxRate;
  }

  getShippingMethods(): Array<{ method: string; rate: number; freeThreshold: number }> {
    return this.shippingRates.map(r => ({
      method: r.method,
      rate: r.baseRate,
      freeThreshold: r.freeThreshold,
    }));
  }

  estimateShipping(subtotal: number, country: string = 'US'): Array<{ method: string; rate: number }> {
    return this.shippingRates.map(r => ({
      method: r.method,
      rate: subtotal >= r.freeThreshold ? 0 : r.baseRate,
    }));
  }

  private round(value: number): number {
    return Math.round(value * 100) / 100;
  }

  formatCurrency(amount: number, currency: string = 'USD'): string {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
    }).format(amount);
  }

  calculateVolumeDiscount(quantity: number, unitPrice: number): number {
    const tiers = [
      { minQuantity: 10, discount: 0.05 },
      { minQuantity: 25, discount: 0.1 },
      { minQuantity: 50, discount: 0.15 },
      { minQuantity: 100, discount: 0.2 },
    ];

    let discount = 0;
    for (const tier of tiers) {
      if (quantity >= tier.minQuantity) {
        discount = tier.discount;
      }
    }

    return this.round(unitPrice * quantity * discount);
  }
}
