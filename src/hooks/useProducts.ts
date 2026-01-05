import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiService } from "../services/api-functional";

const QUERY_KEYS = {
  PRODUCTS: "products",
} as const;

export function useProducts() {
  return useQuery({
    queryKey: [QUERY_KEYS.PRODUCTS],
    queryFn: apiService.getProducts,
    refetchInterval: 5000, // Poll every 5 seconds
    staleTime: 1000, // Consider data stale after 1 second
    retry: 3,
    retryDelay: (attemptIndex) => Math.min(1000 * 2 ** attemptIndex, 30000),
  });
}

export function useMarkProductAsWrong() {
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: async (slug: string) => {
      try {
        await apiService.markProductAsWrong(slug);
      } catch (error) {
        if (error instanceof Error) {
          throw new Error(`Failed to mark product as wrong: ${error.message}`);
        }
        throw new Error('Failed to mark product as wrong');
      }
    },
    onSuccess: () => {
      // Invalidate products query to trigger refetch
      queryClient.invalidateQueries({ queryKey: [QUERY_KEYS.PRODUCTS] });
    },
    onError: (error) => {
      console.error('Mark as wrong error:', error);
    },
  });
}

export function useDeleteProduct() {
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: async (slug: string) => {
      try {
        await apiService.deleteProduct(slug);
      } catch (error) {
        if (error instanceof Error) {
          throw new Error(`Failed to delete product: ${error.message}`);
        }
        throw new Error('Failed to delete product');
      }
    },
    onSuccess: () => {
      // Invalidate products query to trigger refetch
      queryClient.invalidateQueries({ queryKey: [QUERY_KEYS.PRODUCTS] });
    },
    onError: (error) => {
      console.error('Delete product error:', error);
    },
  });
}