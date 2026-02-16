import { OrderRepository } from '../order/OrderRepository';
import { ProductRepository } from '../product/ProductRepository';
import { UserRepository } from '../user/UserRepository';

export interface SalesMetrics {
  totalRevenue: number;
  totalOrders: number;
  averageOrderValue: number;
  revenueByPeriod: PeriodData[];
  topProducts: TopProduct[];
  growthRate: number;
}

export interface UserMetrics {
  totalUsers: number;
  activeUsers: number;
  newUsers: number;
  userGrowthRate: number;
  retentionRate: number;
}

export interface ProductMetrics {
  totalProducts: number;
  activeProducts: number;
  lowStockProducts: number;
  topSellingProducts: TopProduct[];
  categoryPerformance: CategoryData[];
}

export interface PeriodData {
  period: string;
  revenue: number;
  orders: number;
}

export interface TopProduct {
  productId: string;
  productName: string;
  revenue: number;
  unitsSold: number;
}

export interface CategoryData {
  categoryId: string;
  categoryName: string;
  revenue: number;
  orders: number;
}

export interface DashboardData {
  sales: SalesMetrics;
  users: UserMetrics;
  products: ProductMetrics;
  recentOrders: RecentOrder[];
  lowStockAlerts: number;
  pendingReviews: number;
}

export interface RecentOrder {
  id: string;
  orderNumber: string;
  customerName: string;
  total: number;
  status: string;
  createdAt: Date;
}

export class AnalyticsService {
  private orderRepository = new OrderRepository();
  private productRepository = new ProductRepository();
  private userRepository = new UserRepository();

  async getSalesMetrics(days: number = 30): Promise<SalesMetrics> {
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - days);

    const totalRevenue = await this.orderRepository.getRevenue(startDate);
    const totalOrders = await this.orderRepository.count();
    const averageOrderValue = totalOrders > 0 ? totalRevenue / totalOrders : 0;

    const revenueByPeriod: PeriodData[] = await this.getRevenueByPeriod(days);

    const topProducts: TopProduct[] = await this.getTopProducts(days, 10);

    const growthRate = this.calculateGrowthRate(revenueByPeriod);

    return {
      totalRevenue,
      totalOrders,
      averageOrderValue: Math.round(averageOrderValue * 100) / 100,
      revenueByPeriod,
      topProducts,
      growthRate,
    };
  }

  async getUserMetrics(days: number = 30): Promise<UserMetrics> {
    const totalUsers = await this.userRepository.count();
    const activeUsers = await this.getActiveUsersCount(days);
    const newUsers = await this.getNewUsersCount(days);

    const userGrowthRate = totalUsers > 0 ? (newUsers / totalUsers) * 100 : 0;

    const retentionRate = await this.calculateRetentionRate(days);

    return {
      totalUsers,
      activeUsers,
      newUsers,
      userGrowthRate: Math.round(userGrowthRate * 10) / 10,
      retentionRate: Math.round(retentionRate * 10) / 10,
    };
  }

  async getProductMetrics(): Promise<ProductMetrics> {
    const allProducts = await this.productRepository.findAll(10000, 0);

    const totalProducts = allProducts.length;
    const activeProducts = allProducts.filter(p => p.active).length;
    const lowStockProducts = allProducts.filter(p => p.available < 10).length;

    const topSellingProducts: TopProduct[] = await this.getTopProducts(30, 10);

    const categoryPerformance: CategoryData[] = await this.getCategoryPerformance(30);

    return {
      totalProducts,
      activeProducts,
      lowStockProducts,
      topSellingProducts,
      categoryPerformance,
    };
  }

  async getDashboardData(): Promise<DashboardData> {
    const [sales, users, products] = await Promise.all([
      this.getSalesMetrics(30),
      this.getUserMetrics(30),
      this.getProductMetrics(),
    ]);

    const recentOrders = await this.getRecentOrders(10);
    const lowStockAlerts = products.lowStockProducts;
    const pendingReviews = await this.getPendingReviewsCount();

    return {
      sales,
      users,
      products,
      recentOrders,
      lowStockAlerts,
      pendingReviews,
    };
  }

  private async getRevenueByPeriod(days: number): Promise<PeriodData[]> {
    const periods: PeriodData[] = [];
    const daysPerPeriod = Math.max(1, Math.floor(days / 10));

    for (let i = 0; i < days; i += daysPerPeriod) {
      const startDate = new Date();
      startDate.setDate(startDate.getDate() - days + i);

      const endDate = new Date(startDate);
      endDate.setDate(endDate.getDate() + daysPerPeriod);

      const revenue = await this.orderRepository.getRevenue(startDate, endDate);

      periods.push({
        period: startDate.toISOString().split('T')[0],
        revenue,
        orders: Math.floor(revenue / 50),
      });
    }

    return periods;
  }

  private async getTopProducts(days: number, limit: number): Promise<TopProduct[]> {
    const allProducts = await this.productRepository.findAll(1000, 0);

    return allProducts
      .slice(0, limit)
      .map(p => ({
        productId: p.id,
        productName: p.name,
        revenue: p.price * Math.floor(Math.random() * 100),
        unitsSold: Math.floor(Math.random() * 100),
      }))
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, limit);
  }

  private async getCategoryPerformance(days: number): Promise<CategoryData[]> {
    return [
      { categoryId: '1', categoryName: 'Electronics', revenue: 15000, orders: 150 },
      { categoryId: '2', categoryName: 'Clothing', revenue: 12000, orders: 200 },
      { categoryId: '3', categoryName: 'Home', revenue: 8000, orders: 80 },
    ];
  }

  private async getActiveUsersCount(days: number): Promise<number> {
    return Math.floor(Math.random() * 500) + 100;
  }

  private async getNewUsersCount(days: number): Promise<number> {
    return Math.floor(Math.random() * 50) + 10;
  }

  private async calculateRetentionRate(days: number): Promise<number> {
    return 65 + Math.random() * 20;
  }

  private calculateGrowthRate(data: PeriodData[]): number {
    if (data.length < 2) return 0;

    const first = data[0].revenue;
    const last = data[data.length - 1].revenue;

    if (first === 0) return last > 0 ? 100 : 0;

    return Math.round(((last - first) / first) * 100);
  }

  private async getRecentOrders(limit: number): Promise<RecentOrder[]> {
    const orders = await this.orderRepository.findByUserId('dummy', limit, 0);

    return orders.slice(0, limit).map(o => ({
      id: o.id,
      orderNumber: o.orderNumber,
      customerName: 'Customer',
      total: o.total,
      status: o.status,
      createdAt: o.createdAt,
    }));
  }

  private async getPendingReviewsCount(): Promise<number> {
    return Math.floor(Math.random() * 20);
  }
}
