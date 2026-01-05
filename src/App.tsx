import { useState } from "react";
import { Routes, Route, Link, useLocation } from "react-router-dom";
import { ImageSelector } from "./ImageSelector";
import { ProductList } from "./ProductList";
import { ProductReview } from "./ProductReview";
import type { Product } from "./types";
import { Package, Image, ArrowLeft } from "lucide-react";

export function App() {
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const location = useLocation();

  // If a product is selected, show the review view
  if (selectedProduct) {
    return (
      <div className="min-h-screen bg-gray-50">
        <div className="bg-white shadow-sm border-b">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex items-center py-4">
              <button
                onClick={() => setSelectedProduct(null)}
                className="flex items-center gap-2 text-gray-600 hover:text-gray-900 transition-colors"
              >
                <ArrowLeft className="w-5 h-5" />
                Back to Products
              </button>
            </div>
          </div>
        </div>
        <ProductReview
          product={selectedProduct}
          onBack={() => setSelectedProduct(null)}
        />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Navigation */}
      <nav className="bg-white shadow-sm border-b">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center py-4">
            <div className="flex items-center gap-3">
              <div className="bg-blue-600 text-white p-2 rounded-lg">
                <Package className="w-6 h-6" />
              </div>
              <div>
                <h1 className="text-xl font-bold text-gray-900">Product Manager</h1>
                <p className="text-sm text-gray-600">Review and manage your catalog</p>
              </div>
            </div>
            
            <div className="flex gap-2">
              <Link
                to="/"
                className={`flex items-center gap-2 px-4 py-2 rounded-lg transition-colors ${
                  location.pathname === '/' 
                    ? 'bg-blue-600 text-white' 
                    : 'text-gray-600 hover:bg-gray-100'
                }`}
              >
                <Package className="w-4 h-4" />
                Products
              </Link>
              <Link
                to="/images"
                className={`flex items-center gap-2 px-4 py-2 rounded-lg transition-colors ${
                  location.pathname === '/images' 
                    ? 'bg-blue-600 text-white' 
                    : 'text-gray-600 hover:bg-gray-100'
                }`}
              >
                <Image className="w-4 h-4" />
                Duplicate Images
              </Link>
            </div>
          </div>
        </div>
      </nav>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <Routes>
          <Route 
            path="/" 
            element={<ProductList onSelectProduct={setSelectedProduct} />} 
          />
          <Route 
            path="/images" 
            element={<ImageSelector />} 
          />
        </Routes>
      </main>
    </div>
  );
}