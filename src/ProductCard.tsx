import * as React from 'react';
import type { Product } from "./types";
import { Trash2, XCircle, CheckCircle, Clock, AlertCircle } from 'lucide-react';

interface ProductCardProps {
  product: Product;
  onClick: () => void;
  onMarkWrong?: (e: React.MouseEvent) => void;
  onDelete?: (e: React.MouseEvent) => void;
}

const statusConfig = {
  'ok': { icon: CheckCircle, color: 'text-green-600', bgColor: 'bg-green-100', label: 'Approved' },
  'marked-wrong': { icon: XCircle, color: 'text-red-600', bgColor: 'bg-red-100', label: 'Flagged' },
  'processing': { icon: Clock, color: 'text-orange-600', bgColor: 'bg-orange-100', label: 'Processing' },
  'pending-review': { icon: AlertCircle, color: 'text-blue-600', bgColor: 'bg-blue-100', label: 'Needs Review' },
};

export function ProductCard({ product, onClick, onMarkWrong, onDelete }: ProductCardProps) {

  const status = statusConfig[product.reviewStatus] || statusConfig['pending-review'];
  const mainImage = product.images[0];

  return (
    <div 
      className="bg-white rounded-lg shadow-sm border border-gray-200 overflow-hidden hover:shadow-md transition-all duration-200 cursor-pointer group"
      onClick={onClick}
    >
      {/* Image Container */}
      <div className="relative aspect-square bg-gray-50 overflow-hidden">
        {mainImage ? (
          <img 
            src={mainImage} 
            alt={product.name}
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
            onError={(e) => {
              (e.target as HTMLImageElement).src = 'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMjQiIGhlaWdodD0iMjQiIHZpZXdCb3g9IjAgMCAyNCAyNCIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj4KPHBhdGggZD0iTTEyIDlWMTNNMTIgMTdIMTIuMDFNMjEgMTJDMjEgMTYuOTcwNiAxNi45NzA2IDIxIDEyIDIxQzcuMDI5NDQgMjEgMyAxNi45NzA2IDMgMTJDNy4wMjk0NCAzIDEyIDMgM0MxNi45NzA2IDMgMjEgNy4wMjk0NCAyMSAxMloiIHN0cm9rZT0iIzliOWI5YiIgc3Ryb2tlLXdpZHRoPSIyIiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiLz4KPC9zdmc+';
            }}
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center">
            <div className="text-gray-400 text-center">
              <svg className="w-8 h-8 mx-auto mb-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
              </svg>
              <p className="text-xs text-gray-500">No image</p>
            </div>
          </div>
        )}
        
        {/* Status Badge */}
        <div className="absolute top-2 left-2 z-10">
          <div className={`flex items-center gap-1 px-2 py-1 rounded-full text-xs font-medium ${status.bgColor} ${status.color} shadow-sm`}>
            <status.icon className="w-3 h-3" />
            <span>{status.label}</span>
          </div>
        </div>
      </div>

      {/* Content */}
      <div className="p-3 flex flex-col">
        <div>
          <div className="mb-2">
            <h3 className="font-medium text-gray-900 text-sm line-clamp-2 group-hover:text-blue-600 transition-colors">
              {product.name}
            </h3>
            {product.brand && (
              <p className="text-xs text-gray-600 mt-0.5">{product.brand}</p>
            )}
          </div>

          <div className="flex items-center justify-between mb-2">
            <span className="text-base font-bold text-gray-900">${product.price}</span>
            <span className="text-xs text-gray-500">{product.amount}</span>
          </div>
          
          {product.potency && (
            <div className="mb-2">
              <span className="inline-block px-2 py-1 bg-blue-50 text-blue-700 text-xs rounded-full">
                {product.potency}
              </span>
            </div>
          )}
        </div>

        {/* Action Buttons */}
        <div className="flex gap-2 pt-2 border-t border-gray-100 mt-3">
          <button
            onClick={(e) => {
              e.stopPropagation();
              onMarkWrong?.(e);
            }}
            className="flex-1 flex items-center justify-center gap-1 px-3 py-2 rounded-lg bg-orange-50 text-orange-600 hover:bg-orange-100 transition-colors text-xs font-medium"
          >
            <XCircle className="w-3 h-3" />
            <span>Flag</span>
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation();
              onDelete?.(e);
            }}
            className="flex-1 flex items-center justify-center gap-1 px-3 py-2 rounded-lg bg-red-50 text-red-600 hover:bg-red-100 transition-colors text-xs font-medium"
          >
            <Trash2 className="w-3 h-3" />
            <span>Delete</span>
          </button>
        </div>
      </div>
    </div>
  );
}