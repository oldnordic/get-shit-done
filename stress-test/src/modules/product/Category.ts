export interface Category {
  id: string;
  name: string;
  slug: string;
  parentId: string | null;
  description: string;
  image: string | null;
  icon: string | null;
  sortOrder: number;
  active: boolean;
  metadata: Record<string, any>;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateCategoryDto {
  name: string;
  slug?: string;
  parentId?: string;
  description?: string;
  image?: string;
  icon?: string;
  sortOrder?: number;
  active?: boolean;
  metadata?: Record<string, any>;
}

export interface UpdateCategoryDto {
  name?: string;
  slug?: string;
  parentId?: string;
  description?: string;
  image?: string;
  icon?: string;
  sortOrder?: number;
  active?: boolean;
  metadata?: Record<string, any>;
}

export interface CategoryTree extends Category {
  children: CategoryTree[];
  productCount: number;
}

export interface CategoryWithPath extends Category {
  path: Category[];
  depth: number;
}
