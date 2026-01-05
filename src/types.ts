export interface Product {
  name: string;
  price: number;
  amount: string;
  images: string[];
  potency: string;
  benefits: string;
  how_to_use: string;
  servingSize: string;
  description: string;
  ingredients: string[];
  weightGrams: number;
  url: string;
  brand?: string;
  slug?: string;
  index?: number;
  reviewStatus: 'ok' | 'marked-wrong' | 'processing' | 'pending-review';
  originalName?: string;
  searchResults?: SearchResult[];
  newData?: Product;
}

export interface SearchResult {
  title: string;
  url: string;
  description?: string;
}
