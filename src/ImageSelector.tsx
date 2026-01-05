import { useState, useEffect } from "react";

export function ImageSelector() {
  const [images, setImages] = useState<string[]>([]);
  const [selectedImages, setSelectedImages] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    fetchImages();
  }, []);

  const fetchImages = async () => {
    try {
      setLoading(true);
      setError(null);
      const response = await fetch("/api/images");
      if (!response.ok) {
        throw new Error("Failed to fetch images");
      }
      const data = await response.json();
      setImages(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unknown error");
    } finally {
      setLoading(false);
    }
  };

  const toggleSelection = (imageUrl: string) => {
    setSelectedImages((prev) => {
      const newSet = new Set(prev);
      if (newSet.has(imageUrl)) {
        newSet.delete(imageUrl);
      } else {
        newSet.add(imageUrl);
      }
      return newSet;
    });
  };

  const handleDelete = async () => {
    if (selectedImages.size === 0) return;

    if (!confirm(`Are you sure you want to delete ${selectedImages.size} image(s)?`)) {
      return;
    }

    try {
      setDeleting(true);
      const response = await fetch("/api/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ images: Array.from(selectedImages) }),
      });

      if (!response.ok) {
        throw new Error("Failed to delete images");
      }

      const result = await response.json();
      console.log("Delete result:", result);

      // Remove deleted images from the list
      setImages((prev) => prev.filter((img) => !selectedImages.has(img)));
      setSelectedImages(new Set());
      
      alert(`Successfully deleted ${result.deleted} image(s) from ${result.productsUpdated} product(s)`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete images");
      alert("Error deleting images. Please check the console.");
    } finally {
      setDeleting(false);
    }
  };

  if (loading) {
    return (
      <div style={{ padding: "20px", textAlign: "center" }}>
        <p>Loading images...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div style={{ padding: "20px", textAlign: "center" }}>
        <p style={{ color: "red" }}>Error: {error}</p>
        <button onClick={fetchImages}>Retry</button>
      </div>
    );
  }

  return (
    <div style={{ padding: "20px" }}>
      <div style={{ marginBottom: "20px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <h1>Repeated Images</h1>
        <div style={{ display: "flex", gap: "10px", alignItems: "center" }}>
          <span>
            {selectedImages.size} of {images.length} selected
          </span>
          <button
            onClick={handleDelete}
            disabled={selectedImages.size === 0 || deleting}
            style={{
              padding: "10px 20px",
              backgroundColor: selectedImages.size === 0 ? "#ccc" : "#dc3545",
              color: "white",
              border: "none",
              borderRadius: "4px",
              cursor: selectedImages.size === 0 ? "not-allowed" : "pointer",
              fontSize: "16px",
            }}
          >
            {deleting ? "Deleting..." : "Delete Selected"}
          </button>
        </div>
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))",
          gap: "15px",
        }}
      >
        {images.map((imageUrl, index) => {
          const isSelected = selectedImages.has(imageUrl);
          return (
            <div
              key={index}
              onClick={() => toggleSelection(imageUrl)}
              style={{
                position: "relative",
                cursor: "pointer",
                border: isSelected ? "4px solid #007bff" : "2px solid #ddd",
                borderRadius: "8px",
                overflow: "hidden",
                backgroundColor: isSelected ? "#e7f3ff" : "white",
                transition: "all 0.2s",
              }}
            >
              <img
                src={imageUrl}
                alt={`Image ${index + 1}`}
                style={{
                  width: "100%",
                  height: "200px",
                  objectFit: "cover",
                  display: "block",
                }}
                onError={(e) => {
                  const target = e.target as HTMLImageElement;
                  target.style.display = "none";
                  target.parentElement!.innerHTML = `
                    <div style="width: 100%; height: 200px; display: flex; align-items: center; justify-content: center; background: #f0f0f0; color: #666;">
                      Failed to load
                    </div>
                  `;
                }}
              />
              {isSelected && (
                <div
                  style={{
                    position: "absolute",
                    top: "5px",
                    right: "5px",
                    backgroundColor: "#007bff",
                    color: "white",
                    borderRadius: "50%",
                    width: "24px",
                    height: "24px",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: "14px",
                    fontWeight: "bold",
                  }}
                >
                  ✓
                </div>
              )}
            </div>
          );
        })}
      </div>

      {images.length === 0 && (
        <div style={{ textAlign: "center", padding: "40px" }}>
          <p>No images found.</p>
        </div>
      )}
    </div>
  );
}



