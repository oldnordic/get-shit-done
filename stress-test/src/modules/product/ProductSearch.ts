import { ProductRepository } from './ProductRepository';
import { Product } from './Product';

export interface SearchResult extends Product {
  score: number;
  highlightedName?: string;
  highlightedDescription?: string;
}

export interface SearchOptions {
  fuzzy?: boolean;
  threshold?: number;
  highlightResults?: boolean;
}

export class ProductSearch {
  private repository = new ProductRepository();

  async search(
    query: string,
    limit: number = 50,
    options: SearchOptions = {}
  ): Promise<SearchResult[]> {
    const products = await this.repository.search(query, limit);
    const results: SearchResult[] = [];

    const searchTerms = query.toLowerCase().split(/\s+/);

    for (const product of products) {
      const score = this.calculateScore(product, searchTerms);

      if (score > (options.threshold || 0)) {
        const result: SearchResult = {
          ...product,
          score,
        };

        if (options.highlightResults) {
          result.highlightedName = this.highlightText(product.name, searchTerms);
          result.highlightedDescription = this.highlightText(product.description, searchTerms);
        }

        results.push(result);
      }
    }

    results.sort((a, b) => b.score - a.score);

    return results.slice(0, limit);
  }

  async autocomplete(query: string, limit: number = 10): Promise<string[]> {
    const products = await this.repository.search(query, limit * 2);
    const suggestions = new Set<string>();

    const lowerQuery = query.toLowerCase();

    for (const product of products) {
      const words = product.name.toLowerCase().split(/\s+/);

      for (const word of words) {
        if (word.startsWith(lowerQuery) && word.length > 2) {
          suggestions.add(word.charAt(0).toUpperCase() + word.slice(1));
        }
      }

      if (product.name.toLowerCase().startsWith(lowerQuery)) {
        suggestions.add(product.name);
      }

      if (suggestions.size >= limit) {
        break;
      }
    }

    return Array.from(suggestions).slice(0, limit);
  }

  async similarProducts(productId: string, limit: number = 10): Promise<Product[]> {
    const product = await this.repository.findById(productId);
    if (!product) {
      return [];
    }

    const categoryProducts = await this.repository.findByCategory(
      product.categoryId,
      limit + 1
    );

    const similar = categoryProducts
      .filter(p => p.id !== productId)
      .map(p => ({
        product: p,
        score: this.calculateSimilarity(product, p),
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, limit)
      .map(s => s.product);

    return similar;
  }

  private calculateScore(product: Product, searchTerms: string[]): number {
    let score = 0;
    const productName = product.name.toLowerCase();
    const productDescription = product.description.toLowerCase();
    const productSku = product.sku.toLowerCase();
    const productTags = product.tags.map(t => t.toLowerCase());

    for (const term of searchTerms) {
      if (productName === term) {
        score += 100;
      } else if (productName.startsWith(term)) {
        score += 50;
      } else if (productName.includes(term)) {
        score += 25;
      }

      if (productSku === term) {
        score += 40;
      } else if (productSku.includes(term)) {
        score += 20;
      }

      if (productDescription.includes(term)) {
        score += 10;
      }

      for (const tag of productTags) {
        if (tag === term) {
          score += 15;
        } else if (tag.includes(term)) {
          score += 5;
        }
      }
    }

    if (product.featured) {
      score += 5;
    }

    return score;
  }

  private calculateSimilarity(product1: Product, product2: Product): number {
    let similarity = 0;

    if (product1.categoryId === product2.categoryId) {
      similarity += 50;
    }

    const priceRange = Math.abs(product1.price - product2.price);
    const avgPrice = (product1.price + product2.price) / 2;
    const priceDiffPercent = (priceRange / avgPrice) * 100;

    if (priceDiffPercent < 20) {
      similarity += 30;
    } else if (priceDiffPercent < 50) {
      similarity += 15;
    }

    const commonTags = product1.tags.filter(tag => product2.tags.includes(tag));
    similarity += commonTags.length * 5;

    const words1 = new Set(product1.name.toLowerCase().split(/\s+/));
    const words2 = new Set(product2.name.toLowerCase().split(/\s+/));
    const commonWords = [...words1].filter(word => words2.has(word));
    similarity += commonWords.length * 3;

    return similarity;
  }

  private highlightText(text: string, searchTerms: string[]): string {
    let highlighted = text;

    for (const term of searchTerms) {
      const regex = new RegExp(`(${this.escapeRegex(term)})`, 'gi');
      highlighted = highlighted.replace(regex, '<mark>$1</mark>');
    }

    return highlighted;
  }

  private escapeRegex(text: string): string {
    return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }
}
