import { useMemo } from "react";
import type { Product } from "./types";
import { ProductCard } from "./ProductCard";
import { useProducts, useMarkProductAsWrong, useDeleteProduct } from "./hooks/useProducts";
import { useUrlFilters } from "./hooks/useUrlFilters";
import { Search, Filter, RefreshCw, Package, CheckCircle, XCircle, Clock, AlertCircle } from "lucide-react";

interface ProductListProps {
  onSelectProduct: (product: Product) => void;
  onDeleteProduct?: (product: Product) => void;
}

type FilterType = 'all' | 'ok' | 'marked-wrong' | 'processing' | 'pending-review';

const filterOptions: { value: FilterType; label: string; icon: React.ReactNode; color: string }[] = [
  { value: 'all', label: 'All Products', icon: <Package className="w-4 h-4" />, color: 'text-gray-600' },
  { value: 'ok', label: 'Approved', icon: <CheckCircle className="w-4 h-4" />, color: 'text-green-600' },
  { value: 'marked-wrong', label: 'Flagged', icon: <XCircle className="w-4 h-4" />, color: 'text-red-600' },
  { value: 'processing', label: 'Processing', icon: <Clock className="w-4 h-4" />, color: 'text-orange-600' },
  { value: 'pending-review', label: 'Needs Review', icon: <AlertCircle className="w-4 h-4" />, color: 'text-blue-600' },
];

export function ProductList({ onSelectProduct, onDeleteProduct }: ProductListProps) {
  const { filter, search, setFilter, setSearch } = useUrlFilters();
  const { data: products = [], isLoading, error, refetch, isFetching } = useProducts();
  const markAsWrongMutation = useMarkProductAsWrong();
  const deleteProductMutation = useDeleteProduct();

  const filteredProducts = useMemo(() => {
    return products.filter((product) => {
      // Apply status filter
      if (filter !== 'all' && product.reviewStatus !== filter) {
        return false;
      }
      // Apply search filter
      if (search) {
        const searchLower = search.toLowerCase();
        return (
          product.name.toLowerCase().includes(searchLower) ||
          product.brand?.toLowerCase().includes(searchLower) ||
          product.slug?.toLowerCase().includes(searchLower)
        );
      }
      return true;
    });
  }, [products, filter, search]);

  const statusCounts = useMemo(() => {
    return products.reduce(
      (acc, p) => {
        acc[p.reviewStatus] = (acc[p.reviewStatus] || 0) + 1;
        return acc;
      },
      {} as Record<string, number>
    );
  }, [products]);

  const handleMarkWrong = async (product: Product, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!product.slug) {
      alert('Product slug is missing');
      return;
    }
    try {
      await markAsWrongMutation.mutateAsync(product.slug);
    } catch (error) {
      console.error('Error marking product as wrong:', error);
      alert('Failed to mark product as wrong');
    }
  };

  const handleDeleteProduct = async (product: Product, e: React.MouseEvent) => {
    e.stopPropagation();
    
    if (!product.slug) {
      alert('Product slug is missing');
      return;
    }
    
    if (!confirm(`Are you sure you want to delete "${product.name}"? This action cannot be undone.`)) {
      return;
    }
    
    try {
      await deleteProductMutation.mutateAsync(product.slug);
      
      if (onDeleteProduct) {
        onDeleteProduct(product);
      }
      
      alert('Product deleted successfully!');
    } catch (error) {
      console.error('Error deleting product:', error);
      alert('Failed to delete product');
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
          <p className="text-gray-600">Loading products...</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <div className="text-center">
          <div className="text-red-600 mb-4">
            <AlertCircle className="w-12 h-12 mx-auto" />
          </div>
          <p className="text-gray-800 font-medium mb-2">Error loading products</p>
          <p className="text-gray-600 text-sm mb-4">{error.message}</p>
          <button 
            onClick={() => refetch()} 
            className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
          >
            Try Again
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <div className="bg-white shadow-sm border-b">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div>
              <h1 className="text-3xl font-bold text-gray-900">Product Review</h1>
              <p className="text-gray-600 mt-1">Manage and review your product catalog</p>
            </div>
            
            {/* Stats */}
            <div className="flex flex-wrap gap-4">
              <div className="bg-gray-100 rounded-lg px-4 py-2">
                <div className="flex items-center gap-2">
                  <Package className="w-4 h-4 text-gray-600" />
                  <span className="text-sm font-medium text-gray-900">{products.length}</span>
                  <span className="text-sm text-gray-600">Total</span>
                </div>
              </div>
              <div className="bg-green-100 rounded-lg px-4 py-2">
                <div className="flex items-center gap-2">
                  <CheckCircle className="w-4 h-4 text-green-600" />
                  <span className="text-sm font-medium text-green-900">{statusCounts['ok'] || 0}</span>
                  <span className="text-sm text-green-700">Approved</span>
                </div>
              </div>
              <div className="bg-red-100 rounded-lg px-4 py-2">
                <div className="flex items-center gap-2">
                  <XCircle className="w-4 h-4 text-red-600" />
                  <span className="text-sm font-medium text-red-900">{statusCounts['marked-wrong'] || 0}</span>
                  <span className="text-sm text-red-700">Flagged</span>
                </div>
              </div>
              <div className="bg-orange-100 rounded-lg px-4 py-2">
                <div className="flex items-center gap-2">
                  <Clock className="w-4 h-4 text-orange-600" />
                  <span className="text-sm font-medium text-orange-900">{statusCounts['processing'] || 0}</span>
                  <span className="text-sm text-orange-700">Processing</span>
                </div>
              </div>
              <div className="bg-blue-100 rounded-lg px-4 py-2">
                <div className="flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-blue-600" />
                  <span className="text-sm font-medium text-blue-900">{statusCounts['pending-review'] || 0}</span>
                  <span className="text-sm text-blue-700">Needs Review</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white border-b">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
          <div className="flex flex-col lg:flex-row gap-4">
            {/* Search */}
            <div className="flex-1">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-5 h-5" />
                <input
                  type="text"
                  placeholder="Search products by name, brand, or slug..."
                  value={search}
                  onChange={(e) => {
                    const target = e.target as HTMLInputElement;
                    setSearch(target.value);
                  }}
                  className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none transition-all"
                />
                {search && (
                  <button
                    onClick={() => setSearch('')}
                    className="absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-400 hover:text-gray-600"
                  >
                    ×
                  </button>
                )}
              </div>
            </div>

            {/* Filter Buttons */}
            <div className="flex items-center gap-2">
              <Filter className="w-5 h-5 text-gray-600" />
              <div className="flex gap-2">
                {filterOptions.map((option) => (
                  <button
                    key={option.value}
                    onClick={() => setFilter(option.value)}
                    className={`flex items-center gap-2 px-3 py-2 rounded-lg border transition-all ${
                      filter === option.value
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-50'
                    }`}
                  >
                    {option.icon}
                    <span className="text-sm font-medium">{option.label}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Refresh Button */}
            <button
              onClick={() => refetch()}
              disabled={isFetching}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg border transition-all ${
                isFetching
                  ? 'bg-gray-100 text-gray-400 border-gray-200 cursor-not-allowed'
                  : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-50'
              }`}
            >
              <RefreshCw className={`w-4 h-4 ${isFetching ? 'animate-spin' : ''}`} />
              <span className="text-sm font-medium">Refresh</span>
            </button>
          </div>
        </div>
      </div>

      {/* Product Grid */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {filteredProducts.length === 0 ? (
          <div className="text-center py-12">
            <Package className="w-16 h-16 text-gray-300 mx-auto mb-4" />
            <h3 className="text-lg font-medium text-gray-900 mb-2">No products found</h3>
            <p className="text-gray-600">
              {search || filter !== 'all' 
                ? "Try adjusting your search or filter criteria."
                : "No products available at the moment."
              }
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
            {filteredProducts.map((product) => (
              <ProductCard
                key={product.slug || product.index}
                product={product}
                onClick={() => onSelectProduct(product)}
                onMarkWrong={(e) => handleMarkWrong(product, e)}
                onDelete={(e) => handleDeleteProduct(product, e)}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}