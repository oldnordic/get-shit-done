export interface Discount {
  id: string;
  code: string;
  type: 'percentage' | 'fixed' | 'shipping';
  value: number;
  minPurchase: number;
  maxDiscount?: number;
  usageLimit: number;
  usedCount: number;
  validFrom: Date;
  validUntil: Date;
  applicableCategories?: string[];
  applicableProducts?: string[];
  userLimit?: number;
  active: boolean;
}

export interface DiscountApplication {
  discountId: string;
  code: string;
  amount: number;
  type: string;
  message: string;
}

export interface UserDiscountUsage {
  userId: string;
  discountId: string;
  usageCount: number;
  lastUsedAt: Date;
}

export class DiscountService {
  private discounts: Map<string, Discount> = new Map();
  private userUsage: Map<string, UserDiscountUsage[]> = new Map();

  constructor() {
    this.initializeDefaultDiscounts();
  }

  async validateCode(code: string, userId?: string): Promise<DiscountApplication | null> {
    const discount = this.discounts.get(code.toUpperCase());

    if (!discount) {
      return {
        discountId: '',
        code,
        amount: 0,
        type: 'invalid',
        message: 'Discount code not found',
      };
    }

    if (!discount.active) {
      return {
        discountId: discount.id,
        code,
        amount: 0,
        type: 'inactive',
        message: 'This discount code is no longer active',
      };
    }

    const now = new Date();
    if (now < discount.validFrom || now > discount.validUntil) {
      return {
        discountId: discount.id,
        code,
        amount: 0,
        type: 'expired',
        message: 'This discount code has expired',
      };
    }

    if (discount.usageLimit > 0 && discount.usedCount >= discount.usageLimit) {
      return {
        discountId: discount.id,
        code,
        amount: 0,
        type: 'limit_reached',
        message: 'This discount code has reached its usage limit',
      };
    }

    if (userId && discount.userLimit) {
      const userDiscountUses = this.userUsage.get(userId) || [];
      const usage = userDiscountUses.find(u => u.discountId === discount.id);
      if (usage && usage.usageCount >= discount.userLimit) {
        return {
          discountId: discount.id,
          code,
          amount: 0,
          type: 'user_limit_reached',
          message: `You have reached the maximum usage limit for this code`,
        };
      }
    }

    return null;
  }

  async applyDiscount(
    code: string,
    subtotal: number,
    userId?: string
  ): Promise<DiscountApplication> {
    const validation = await this.validateCode(code, userId);
    if (validation) {
      return validation;
    }

    const discount = this.discounts.get(code.toUpperCase())!;

    if (discount.minPurchase > 0 && subtotal < discount.minPurchase) {
      return {
        discountId: discount.id,
        code,
        amount: 0,
        type: 'min_purchase',
        message: `Minimum purchase of $${discount.minPurchase} required`,
      };
    }

    let amount = 0;

    switch (discount.type) {
      case 'percentage':
        amount = subtotal * (discount.value / 100);
        if (discount.maxDiscount) {
          amount = Math.min(amount, discount.maxDiscount);
        }
        break;
      case 'fixed':
        amount = Math.min(discount.value, subtotal);
        break;
      case 'shipping':
        amount = discount.value;
        break;
    }

    amount = Math.round(amount * 100) / 100;

    if (userId) {
      this.recordUsage(userId, discount.id);
    }

    return {
      discountId: discount.id,
      code,
      amount,
      type: discount.type,
      message: `Discount applied: ${code}`,
    };
  }

  async getBestDiscount(
    codes: string[],
    subtotal: number,
    userId?: string
  ): Promise<DiscountApplication> {
    let best: DiscountApplication = {
      discountId: '',
      code: '',
      amount: 0,
      type: 'none',
      message: 'No valid discount codes',
    };

    for (const code of codes) {
      const application = await this.applyDiscount(code, subtotal, userId);
      if (application.amount > best.amount) {
        best = application;
      }
    }

    return best;
  }

  recordUsage(userId: string, discountId: string): void {
    let userDiscounts = this.userUsage.get(userId) || [];
    const existing = userDiscounts.find(u => u.discountId === discountId);

    if (existing) {
      existing.usageCount++;
      existing.lastUsedAt = new Date();
    } else {
      userDiscounts.push({
        userId,
        discountId,
        usageCount: 1,
        lastUsedAt: new Date(),
      });
    }

    this.userUsage.set(userId, userDiscounts);

    const discount = this.discounts.get(discountId);
    if (discount) {
      discount.usedCount++;
    }
  }

  getUserUsage(userId: string): UserDiscountUsage[] {
    return this.userUsage.get(userId) || [];
  }

  addDiscount(discount: Discount): void {
    this.discounts.set(discount.code.toUpperCase(), discount);
  }

  removeDiscount(code: string): boolean {
    return this.discounts.delete(code.toUpperCase());
  }

  getAllDiscounts(): Discount[] {
    return Array.from(this.discounts.values());
  }

  getActiveDiscounts(): Discount[] {
    const now = new Date();
    return Array.from(this.discounts.values()).filter(
      d => d.active && now >= d.validFrom && now <= d.validUntil
    );
  }

  private initializeDefaultDiscounts(): void {
    const now = new Date();
    const nextYear = new Date(now.getFullYear() + 1, now.getMonth(), now.getDate());

    const defaults: Discount[] = [
      {
        id: 'disc_1',
        code: 'WELCOME10',
        type: 'percentage',
        value: 10,
        minPurchase: 0,
        usageLimit: 10000,
        usedCount: 0,
        validFrom: now,
        validUntil: nextYear,
        userLimit: 1,
        active: true,
      },
      {
        id: 'disc_2',
        code: 'SAVE20',
        type: 'percentage',
        value: 20,
        minPurchase: 100,
        usageLimit: 5000,
        usedCount: 0,
        validFrom: now,
        validUntil: nextYear,
        userLimit: 3,
        active: true,
      },
      {
        id: 'disc_3',
        code: 'FREESHIP',
        type: 'shipping',
        value: 9.99,
        minPurchase: 50,
        usageLimit: 10000,
        usedCount: 0,
        validFrom: now,
        validUntil: nextYear,
        active: true,
      },
      {
        id: 'disc_4',
        code: 'FLAT10',
        type: 'fixed',
        value: 10,
        minPurchase: 50,
        maxDiscount: 10,
        usageLimit: 5000,
        usedCount: 0,
        validFrom: now,
        validUntil: nextYear,
        active: true,
      },
    ];

    for (const discount of defaults) {
      this.discounts.set(discount.code, discount);
    }
  }
}
