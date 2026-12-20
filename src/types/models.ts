export type UserRole = 'user' | 'admin';

export interface AuthUser {
  id: number;
  email: string;
  role: UserRole;
}

export interface ProductImage {
  id: number;
  s3Key: string;
  url: string | null;
  position: number;
}

export interface ProductRecord {
  id: number;
  name: string;
  slug: string;
  description: string;
  price_cents: number;
  is_active: boolean;
  created_at: Date;
  updated_at: Date;
}

export interface ProductWithImages extends ProductRecord {
  images: ProductImage[];
}
