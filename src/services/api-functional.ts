import type { Product } from "../types";

const API_BASE_URL = "/api";

// Functional approach to avoid 'this' binding issues
const createApiService = () => {
  const fetchWithError = async <T>(url: string, options?: RequestInit): Promise<T> => {
    try {
      const response = await fetch(url, options);
      
      if (!response.ok) {
        const errorData = await response.json().catch(() => ({ message: 'Unknown error' }));
        throw new Error(`API Error ${response.status}: ${errorData.message || response.statusText}`);
      }
      
      return await response.json();
    } catch (error) {
      if (error instanceof Error) {
        throw error;
      }
      throw new Error('Network error occurred');
    }
  };

  return {
    getProducts: async (): Promise<Product[]> => {
      return fetchWithError<Product[]>(`${API_BASE_URL}/products`);
    },

    markProductAsWrong: async (slug: string): Promise<void> => {
      await fetchWithError<void>(`${API_BASE_URL}/products/${slug}/mark-wrong`, {
        method: "POST",
        headers: {
          'Content-Type': 'application/json',
        },
      });
    },

    deleteProduct: async (slug: string): Promise<void> => {
      await fetchWithError<void>(`${API_BASE_URL}/products/${slug}/delete`, {
        method: "DELETE",
      });
    },
  };
};

export const apiService = createApiService();