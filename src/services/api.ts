import type { Product } from "../types";

const API_BASE_URL = "/api";

class ApiService {
  private fetchWithError = async <T>(url: string, options?: RequestInit): Promise<T> => {
    const response = await fetch(url, options);
    
    if (!response.ok) {
      throw new Error(`API Error: ${response.status} ${response.statusText}`);
    }
    
    return response.json() as Promise<T>;
  };

  getProducts = async (): Promise<Product[]> => {
    return this.fetchWithError<Product[]>(`${API_BASE_URL}/products`);
  };

  markProductAsWrong = async (slug: string): Promise<void> => {
    await this.fetchWithError<void>(`${API_BASE_URL}/products/${slug}/mark-wrong`, {
      method: "POST",
    });
  };

  deleteProduct = async (slug: string): Promise<void> => {
    await this.fetchWithError<void>(`${API_BASE_URL}/products/${slug}/delete`, {
      method: "DELETE",
    });
  };
}

export const apiService = new ApiService();