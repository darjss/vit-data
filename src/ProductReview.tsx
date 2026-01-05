import { useState, useEffect } from "react";
import type { Product, SearchResult } from "./types";

interface ProductReviewProps {
  product: Product;
  onBack: () => void;
}

export function ProductReview({ product, onBack }: ProductReviewProps) {
  const [productData, setProductData] = useState<Product>(product);
  const [searchQuery, setSearchQuery] = useState(product.name);
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedUrl, setSelectedUrl] = useState<string | null>(null);
  const [imagePreviews, setImagePreviews] = useState<Record<string, string[]>>({});

  // Poll for updates when processing
  useEffect(() => {
    if (productData.reviewStatus === 'processing') {
      const interval = setInterval(fetchProductStatus, 2000);
      return () => clearInterval(interval);
    }
  }, [productData.reviewStatus]);

  const fetchProductStatus = async () => {
    try {
      const response = await fetch(`/api/products/${product.slug}`);
      if (response.ok) {
        const data = await response.json() as Product;
        setProductData(data);
        if (data.reviewStatus !== 'processing') {
          setProcessing(false);
        }
      }
    } catch (err) {
      console.error("Error fetching product status:", err);
    }
  };

  const fetchImagePreviews = async (results: SearchResult[]) => {
    const previews: Record<string, string[]> = {};
    
    // Fetch images for each search result
    for (const result of results) {
      try {
        const response = await fetch(`/api/preview-images?url=${encodeURIComponent(result.url)}`);
        if (response.ok) {
          const data = await response.json() as { images?: string[] };
          previews[result.url] = data.images || [];
        }
      } catch (err) {
        console.error('Failed to fetch image preview for:', result.url, err);
        previews[result.url] = [];
      }
    }
    
    setImagePreviews(previews);
  };

  const handleSearch = async () => {
    if (!searchQuery.trim()) return;

    setSearching(true);
    setError(null);
    try {
      const response = await fetch(`/api/search?q=${encodeURIComponent(searchQuery)}`);
      if (!response.ok) {
        throw new Error("Search failed");
      }
      const data = await response.json() as { results?: SearchResult[] };
      setSearchResults(data.results || []);
      
      // Fetch image previews for search results
      if (data.results && data.results.length > 0) {
        fetchImagePreviews(data.results);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Search failed");
    } finally {
      setSearching(false);
    }
  };

  const handleMarkWrong = async () => {
    try {
      const response = await fetch(`/api/products/${product.slug}/mark-wrong`, {
        method: "POST",
      });
      if (response.ok) {
        setProductData({ ...productData, reviewStatus: 'marked-wrong' });
      }
    } catch (err) {
      setError("Failed to mark as wrong");
    }
  };

  const handleSelectResult = async (url: string) => {
    setSelectedUrl(url);
    setProcessing(true);
    setError(null);

    try {
      const response = await fetch(`/api/products/${product.slug}/select`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      });

      if (!response.ok) {
        throw new Error("Failed to start processing");
      }

      setProductData({ ...productData, reviewStatus: 'processing' });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to process");
      setProcessing(false);
    }
  };

  const handleConfirm = async () => {
    try {
      const response = await fetch(`/api/products/${product.slug}/confirm`, {
        method: "POST",
      });
      if (response.ok) {
        onBack();
      }
    } catch (err) {
      setError("Failed to confirm changes");
    }
  };

  const handleReject = async () => {
    try {
      const response = await fetch(`/api/products/${product.slug}/reject`, {
        method: "POST",
      });
      if (response.ok) {
        onBack();
      }
    } catch (err) {
      setError("Failed to reject changes");
    }
  };

  const handleRetry = async () => {
    setRetrying(true);
    setError(null);

    try {
      const response = await fetch(`/api/products/${product.slug}/retry`, {
        method: "POST",
      });

      if (!response.ok) {
        throw new Error("Failed to start retry");
      }

      setProductData({ ...productData, reviewStatus: 'processing' });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Retry failed");
    } finally {
      setRetrying(false);
    }
  };

  return (
    <div style={{ padding: "20px", maxWidth: "1200px", margin: "0 auto" }}>
      {/* Header */}
      <div style={{ marginBottom: "20px", display: "flex", alignItems: "center", gap: "16px" }}>
        <button
          onClick={onBack}
          style={{
            padding: "8px 16px",
            border: "1px solid #ddd",
            borderRadius: "4px",
            backgroundColor: "white",
            cursor: "pointer",
          }}
        >
          Back to List
        </button>
        <h1 style={{ margin: 0, flex: 1 }}>Review Product</h1>
        <StatusBadge status={productData.reviewStatus} />
      </div>

      {error && (
        <div
          style={{
            padding: "12px",
            backgroundColor: "#ffebee",
            color: "#c62828",
            borderRadius: "4px",
            marginBottom: "16px",
          }}
        >
          {error}
        </div>
      )}

      {/* Current Product Info */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "300px 1fr",
          gap: "24px",
          marginBottom: "24px",
        }}
      >
        {/* Left: Current Images */}
        <div>
          <h3 style={{ marginTop: 0 }}>Current Product</h3>
          <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
            {productData.images.slice(0, 4).map((img, i) => (
              <img
                key={i}
                src={img}
                alt={`Product ${i + 1}`}
                style={{
                  width: "100%",
                  height: "150px",
                  objectFit: "contain",
                  border: "1px solid #ddd",
                  borderRadius: "4px",
                  backgroundColor: "#f5f5f5",
                }}
              />
            ))}
          </div>
        </div>

        {/* Right: Product Details */}
        <div>
          <h3 style={{ marginTop: 0 }}>{productData.name}</h3>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
            <InfoRow label="Brand" value={productData.brand || "N/A"} />
            <InfoRow label="Price" value={`$${productData.price?.toFixed(2) || "N/A"}`} />
            <InfoRow label="Amount" value={productData.amount || "N/A"} />
            <InfoRow label="Serving Size" value={productData.servingSize || "N/A"} />
          </div>
          <div style={{ marginTop: "12px" }}>
            <InfoRow label="URL" value={productData.url} isLink />
          </div>

          {/* Actions */}
          {productData.reviewStatus === 'ok' && (
            <button
              onClick={handleMarkWrong}
              style={{
                marginTop: "16px",
                padding: "10px 20px",
                backgroundColor: "#dc3545",
                color: "white",
                border: "none",
                borderRadius: "4px",
                cursor: "pointer",
                fontSize: "14px",
              }}
            >
              Mark as Wrong
            </button>
          )}
          
          {/* Retry button for failed processes */}
          {productData.reviewStatus === 'marked-wrong' && (
            <button
              onClick={handleRetry}
              disabled={retrying}
              style={{
                marginTop: "16px",
                marginLeft: "12px",
                padding: "10px 20px",
                backgroundColor: retrying ? "#ccc" : "#28a745",
                color: "white",
                border: "none",
                borderRadius: "4px",
                cursor: retrying ? "not-allowed" : "pointer",
                fontSize: "14px",
              }}
            >
              {retrying ? "Retrying..." : "Retry Process"}
            </button>
          )}
        </div>
      </div>

      {/* Search Section - shown when marked wrong */}
      {(productData.reviewStatus === 'marked-wrong' || productData.reviewStatus === 'processing') && (
        <div style={{ marginBottom: "24px" }}>
          <h3>Search for Correct Product</h3>
          <div style={{ display: "flex", gap: "12px", marginBottom: "16px" }}>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                const target = e.target as HTMLInputElement;
                setSearchQuery(target.value);
              }}
              onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
              placeholder="Search Amazon..."
              style={{
                flex: 1,
                padding: "10px 14px",
                fontSize: "14px",
                border: "1px solid #ddd",
                borderRadius: "4px",
              }}
            />
            <button
              onClick={handleSearch}
              disabled={searching}
              style={{
                padding: "10px 24px",
                backgroundColor: "#007bff",
                color: "white",
                border: "none",
                borderRadius: "4px",
                cursor: searching ? "not-allowed" : "pointer",
                fontSize: "14px",
              }}
            >
              {searching ? "Searching..." : "Search"}
            </button>
          </div>

          {/* Search Results */}
          {searchResults.length > 0 && (
            <div
              style={{
                border: "1px solid #ddd",
                borderRadius: "8px",
                overflow: "hidden",
              }}
            >
              {searchResults.map((result, i) => (
                <div
                  key={i}
                  style={{
                    padding: "12px 16px",
                    borderBottom: i < searchResults.length - 1 ? "1px solid #eee" : "none",
                    display: "flex",
                    alignItems: "center",
                    gap: "12px",
                    backgroundColor: selectedUrl === result.url ? "#e3f2fd" : "white",
                  }}
                >
                  {/* Image Preview */}
                  {imagePreviews[result.url] && imagePreviews[result.url]!.length > 0 && (
                    <div style={{ display: "flex", gap: "4px" }}>
                      {imagePreviews[result.url]!.slice(0, 2).map((img, imgIndex) => (
                        <img
                          key={imgIndex}
                          src={img}
                          alt={`Preview ${imgIndex + 1}`}
                          style={{
                            width: "60px",
                            height: "60px",
                            objectFit: "cover",
                            borderRadius: "4px",
                            border: "1px solid #ddd",
                          }}
                        />
                      ))}
                    </div>
                  )}
                  
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: "500", marginBottom: "4px" }}>
                      {result.title}
                    </div>
                    <div style={{ fontSize: "12px", color: "#666" }}>
                      {result.url}
                    </div>
                    {result.description && (
                      <div style={{ fontSize: "13px", color: "#444", marginTop: "4px" }}>
                        {result.description}
                      </div>
                    )}
                  </div>
                  <button
                    onClick={() => handleSelectResult(result.url)}
                    disabled={processing}
                    style={{
                      padding: "8px 16px",
                      backgroundColor: selectedUrl === result.url ? "#4caf50" : "#007bff",
                      color: "white",
                      border: "none",
                      borderRadius: "4px",
                      cursor: processing ? "not-allowed" : "pointer",
                      fontSize: "13px",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {selectedUrl === result.url && processing ? "Processing..." : "Select"}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Processing Status */}
      {productData.reviewStatus === 'processing' && (
        <div
          style={{
            padding: "20px",
            backgroundColor: "#fff3e0",
            borderRadius: "8px",
            textAlign: "center",
            marginBottom: "24px",
          }}
        >
          <div style={{ fontSize: "18px", marginBottom: "8px" }}>
            Processing...
          </div>
          <div style={{ color: "#666" }}>
            Scraping images and updating product data. This may take a minute.
          </div>
        </div>
      )}

      {/* Comparison View - shown when pending review */}
      {productData.reviewStatus === 'pending-review' && productData.newData && (
        <div>
          <h3>Review Changes</h3>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "1fr 1fr",
              gap: "24px",
              marginBottom: "24px",
            }}
          >
            {/* Old Data */}
            <div style={{ border: "1px solid #ffcdd2", borderRadius: "8px", padding: "16px" }}>
              <h4 style={{ margin: "0 0 12px 0", color: "#c62828" }}>Old Data</h4>
              <ComparisonImages images={product.images} />
              <div style={{ marginTop: "12px" }}>
                <InfoRow label="URL" value={product.url} isLink />
              </div>
            </div>

            {/* New Data */}
            <div style={{ border: "1px solid #c8e6c9", borderRadius: "8px", padding: "16px" }}>
              <h4 style={{ margin: "0 0 12px 0", color: "#2e7d32" }}>New Data</h4>
              <ComparisonImages images={productData.newData.images} />
              <div style={{ marginTop: "12px" }}>
                <InfoRow label="URL" value={productData.newData.url} isLink />
              </div>
            </div>
          </div>

          {/* Confirm/Reject Buttons */}
          <div style={{ display: "flex", gap: "12px", justifyContent: "center" }}>
            <button
              onClick={handleReject}
              style={{
                padding: "12px 32px",
                backgroundColor: "#dc3545",
                color: "white",
                border: "none",
                borderRadius: "4px",
                cursor: "pointer",
                fontSize: "16px",
              }}
            >
              Reject Changes
            </button>
            <button
              onClick={handleConfirm}
              style={{
                padding: "12px 32px",
                backgroundColor: "#28a745",
                color: "white",
                border: "none",
                borderRadius: "4px",
                cursor: "pointer",
                fontSize: "16px",
              }}
            >
              Confirm & Save
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// Helper Components
function StatusBadge({ status }: { status: string }) {
  const colors: Record<string, { bg: string; text: string }> = {
    'ok': { bg: '#e8f5e9', text: '#2e7d32' },
    'marked-wrong': { bg: '#ffebee', text: '#c62828' },
    'processing': { bg: '#fff3e0', text: '#ef6c00' },
    'pending-review': { bg: '#e3f2fd', text: '#1565c0' },
  };
  const color = colors[status] || colors['ok'] || { bg: '#e8f5e9', text: '#2e7d32' };

  return (
    <span
      style={{
        padding: "6px 12px",
        backgroundColor: color.bg,
        color: color.text,
        borderRadius: "4px",
        fontSize: "14px",
        fontWeight: "bold",
        textTransform: "capitalize",
      }}
    >
      {status.replace('-', ' ')}
    </span>
  );
}

function InfoRow({ label, value, isLink }: { label: string; value: string; isLink?: boolean }) {
  return (
    <div style={{ marginBottom: "4px" }}>
      <span style={{ color: "#666", fontSize: "13px" }}>{label}: </span>
      {isLink ? (
        <a
          href={value}
          target="_blank"
          rel="noopener noreferrer"
          style={{ fontSize: "13px", color: "#007bff", wordBreak: "break-all" }}
        >
          {value}
        </a>
      ) : (
        <span style={{ fontSize: "14px" }}>{value}</span>
      )}
    </div>
  );
}

function ComparisonImages({ images }: { images: string[] }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "8px" }}>
      {images.slice(0, 6).map((img, i) => (
        <img
          key={i}
          src={img}
          alt={`Image ${i + 1}`}
          style={{
            width: "100%",
            height: "80px",
            objectFit: "contain",
            border: "1px solid #ddd",
            borderRadius: "4px",
            backgroundColor: "#f5f5f5",
          }}
        />
      ))}
    </div>
  );
}
