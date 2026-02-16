import { Payment, PaymentMethod, PaymentStatus } from './Order';

export interface PaymentResult {
  success: boolean;
  payment?: Payment;
  error?: string;
  transactionId?: string;
}

export interface RefundResult {
  success: boolean;
  refundAmount: number;
  transactionId?: string;
  error?: string;
}

export interface CardDetails {
  cardNumber: string;
  cardExpiry: string;
  cardCvv: string;
  cardHolder: string;
}

export class PaymentService {
  async authorize(
    amount: number,
    method: PaymentMethod,
    details?: CardDetails,
    saveCard: boolean = false
  ): Promise<PaymentResult> {
    await this.simulateProcessingDelay();

    if (method === PaymentMethod.CREDIT_CARD || method === PaymentMethod.DEBIT_CARD) {
      if (!details) {
        return {
          success: false,
          error: 'Card details are required for card payments',
        };
      }

      const validation = this.validateCardDetails(details);
      if (!validation.valid) {
        return {
          success: false,
          error: validation.error,
        };
      }

      if (this.shouldSimulateFailure()) {
        return {
          success: false,
          error: 'Card declined',
        };
      }

      const transactionId = this.generateTransactionId();

      return {
        success: true,
        transactionId,
        payment: {
          id: this.generatePaymentId(),
          method,
          status: PaymentStatus.AUTHORIZED,
          amount,
          currency: 'USD',
          transactionId,
          lastFour: details.cardNumber.slice(-4),
          cardType: this.detectCardType(details.cardNumber),
        },
      };
    }

    if (method === PaymentMethod.PAYPAL) {
      const transactionId = this.generateTransactionId();

      return {
        success: true,
        transactionId,
        payment: {
          id: this.generatePaymentId(),
          method,
          status: PaymentStatus.AUTHORIZED,
          amount,
          currency: 'USD',
          transactionId,
        },
      };
    }

    if (method === PaymentMethod.CASH_ON_DELIVERY) {
      return {
        success: true,
        transactionId: this.generateTransactionId(),
        payment: {
          id: this.generatePaymentId(),
          method,
          status: PaymentStatus.PENDING,
          amount,
          currency: 'USD',
          transactionId: this.generateTransactionId(),
        },
      };
    }

    return {
      success: false,
      error: 'Payment method not supported',
    };
  }

  async capture(transactionId: string, amount: number): Promise<PaymentResult> {
    await this.simulateProcessingDelay();

    return {
      success: true,
      transactionId,
      payment: {
        id: this.generatePaymentId(),
        method: PaymentMethod.CREDIT_CARD,
        status: PaymentStatus.CAPTURED,
        amount,
        currency: 'USD',
        transactionId,
        paidAt: new Date(),
      },
    };
  }

  async refund(
    transactionId: string,
    amount: number,
    reason?: string
  ): Promise<RefundResult> {
    await this.simulateProcessingDelay();

    const refundTransactionId = `REF-${this.generateTransactionId()}`;

    return {
      success: true,
      refundAmount: amount,
      transactionId: refundTransactionId,
    };
  }

  async partialRefund(
    transactionId: string,
    amount: number,
    reason?: string
  ): Promise<RefundResult> {
    await this.simulateProcessingDelay();

    const refundTransactionId = `PREF-${this.generateTransactionId()}`;

    return {
      success: true,
      refundAmount: amount,
      transactionId: refundTransactionId,
    };
  }

  async void(transactionId: string): Promise<PaymentResult> {
    await this.simulateProcessingDelay();

    return {
      success: true,
      transactionId,
      payment: {
        id: this.generatePaymentId(),
        method: PaymentMethod.CREDIT_CARD,
        status: PaymentStatus.REFUNDED,
        amount: 0,
        currency: 'USD',
        transactionId,
      },
    };
  }

  validateCardDetails(details: CardDetails): { valid: boolean; error?: string } {
    if (!details.cardNumber || details.cardNumber.length < 13 || details.cardNumber.length > 19) {
      return { valid: false, error: 'Invalid card number' };
    }

    if (!this.luhnCheck(details.cardNumber)) {
      return { valid: false, error: 'Invalid card number' };
    }

    if (!details.cardExpiry || !/^\d{2}\/\d{2}$/.test(details.cardExpiry)) {
      return { valid: false, error: 'Invalid expiry date (use MM/YY format)' };
    }

    const [month, year] = details.cardExpiry.split('/').map(Number);
    const now = new Date();
    const expiry = new Date(2000 + year, month - 1);

    if (expiry < now) {
      return { valid: false, error: 'Card has expired' };
    }

    if (!details.cardCvv || details.cardCvv.length < 3 || details.cardCvv.length > 4) {
      return { valid: false, error: 'Invalid CVV' };
    }

    if (!details.cardHolder || details.cardHolder.trim().length < 2) {
      return { valid: false, error: 'Card holder name is required' };
    }

    return { valid: true };
  }

  detectCardType(cardNumber: string): string {
    const patterns = {
      visa: /^4/,
      mastercard: /^5[1-5]/,
      amex: /^3[47]/,
      discover: /^6(?:011|5)/,
      diners: /^3(?:0[0-5]|[68])/,
      jcb: /^(?:2131|1800|35)/,
    };

    for (const [type, pattern] of Object.entries(patterns)) {
      if (pattern.test(cardNumber)) {
        return type.charAt(0).toUpperCase() + type.slice(1);
      }
    }

    return 'Unknown';
  }

  private luhnCheck(cardNumber: string): boolean {
    const digits = cardNumber.replace(/\D/g, '');
    let sum = 0;
    let isEven = false;

    for (let i = digits.length - 1; i >= 0; i--) {
      let digit = parseInt(digits[i], 10);

      if (isEven) {
        digit *= 2;
        if (digit > 9) {
          digit -= 9;
        }
      }

      sum += digit;
      isEven = !isEven;
    }

    return sum % 10 === 0;
  }

  private generatePaymentId(): string {
    return `pay_${Date.now()}_${Math.random().toString(36).substring(2, 15)}`;
  }

  private generateTransactionId(): string {
    return `txn_${Date.now()}_${Math.random().toString(36).substring(2, 15)}`;
  }

  private async simulateProcessingDelay(): Promise<void> {
    const delay = Math.floor(Math.random() * 500) + 200;
    await new Promise(resolve => setTimeout(resolve, delay));
  }

  private shouldSimulateFailure(): boolean {
    return Math.random() < 0.05;
  }

  formatAmount(amount: number, currency: string = 'USD'): string {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
    }).format(amount);
  }

  getPaymentMethodName(method: PaymentMethod): string {
    const names: Record<PaymentMethod, string> = {
      [PaymentMethod.CREDIT_CARD]: 'Credit Card',
      [PaymentMethod.DEBIT_CARD]: 'Debit Card',
      [PaymentMethod.PAYPAL]: 'PayPal',
      [PaymentMethod.BANK_TRANSFER]: 'Bank Transfer',
      [PaymentMethod.CASH_ON_DELIVERY]: 'Cash on Delivery',
    };

    return names[method] || method;
  }

  getPaymentStatusName(status: PaymentStatus): string {
    const names: Record<PaymentStatus, string> = {
      [PaymentStatus.PENDING]: 'Pending',
      [PaymentStatus.AUTHORIZED]: 'Authorized',
      [PaymentStatus.CAPTURED]: 'Captured',
      [PaymentStatus.FAILED]: 'Failed',
      [PaymentStatus.REFUNDED]: 'Refunded',
      [PaymentStatus.PARTIALLY_REFUNDED]: 'Partially Refunded',
    };

    return names[status] || status;
  }
}
