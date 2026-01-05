interface Product {
  name: string;
  url: string;
  images: string[];
  [key: string]: any;
}

interface UploadResponse {
  message: string;
  url: string;
  thumbnailUrl?: string;
}

interface UploadError {
  productUrl: string;
  error: string;
  timestamp: string;
}

/**
 * Slugify a product name for directory naming
 */
function slugify(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, '') // Remove special characters
    .replace(/[\s_-]+/g, '-') // Replace spaces, underscores, and multiple hyphens with single hyphen
    .replace(/^-+|-+$/g, ''); // Remove leading/trailing hyphens
}

/**
 * Check if URL is an Amazon media URL
 */
function isAmazonMediaUrl(url: string): boolean {
  return url.includes('m.media-amazon.com');
}

/**
 * Retry a function with exponential backoff
 */
async function retryWithBackoff<T>(
  fn: () => Promise<T>,
  maxAttempts: number = 3,
  baseDelay: number = 1000
): Promise<T> {
  let lastError: Error | null = null;
  
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));
      
      if (attempt < maxAttempts) {
        const delay = baseDelay * Math.pow(2, attempt - 1);
        console.log(`  ⚠️  Attempt ${attempt} failed, retrying in ${delay}ms...`);
        await Bun.sleep(delay);
      }
    }
  }
  
  throw lastError || new Error('Unknown error');
}

/**
 * Download an image from URL and save to local file
 */
async function downloadImage(imageUrl: string, savePath: string): Promise<void> {
  const response = await fetch(imageUrl);
  if (!response.ok) {
    throw new Error(`Failed to download image: ${response.status} ${response.statusText}`);
  }
  
  const arrayBuffer = await response.arrayBuffer();
  await Bun.write(savePath, arrayBuffer);
}

/**
 * Upload image to API
 */
async function uploadImage(
  imagePath: string,
  productName: string,
  isPrimary: boolean
): Promise<UploadResponse> {
  const file = Bun.file(imagePath);
  if (!(await file.exists())) {
    throw new Error(`Image file not found: ${imagePath}`);
  }

  const formData = new FormData();
  formData.append('image', file);
  formData.append('productName', productName);
  formData.append('isPrimary', isPrimary ? 'true' : 'false');

  const response = await fetch('https://api.vitstore.dev/upload', {
    method: 'POST',
    body: formData,
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`API upload failed: ${response.status} ${response.statusText} - ${errorText}`);
  }

  const result = await response.json() as UploadResponse;
  
  if (!result.url) {
    throw new Error('API response missing url field');
  }

  return result;
}

/**
 * Log error to image-upload-error.json
 */
async function logError(productUrl: string, error: string): Promise<void> {
  const errorEntry: UploadError = {
    productUrl,
    error,
    timestamp: new Date().toISOString(),
  };

  let errors: UploadError[] = [];
  
  // Try to read existing errors
  try {
    const errorFile = Bun.file('image-upload-error.json');
    if (await errorFile.exists()) {
      errors = await errorFile.json();
    }
  } catch (e) {
    // If file doesn't exist or is invalid, start fresh
    errors = [];
  }

  errors.push(errorEntry);
  await Bun.write('image-upload-error.json', JSON.stringify(errors, null, 2));
}

/**
 * Save progress to product-final-final.json
 */
async function saveProgress(products: Product[]): Promise<void> {
  await Bun.write('product-final-final.json', JSON.stringify(products, null, 2));
}

/**
 * Process a single image: download, upload, and return uploaded URL(s)
 */
async function processImage(
  imageUrl: string,
  productName: string,
  productUrl: string,
  imageIndex: number,
  totalImages: number,
  productSlug: string
): Promise<string[]> {
  const isPrimary = imageIndex === 0;
  const imageFileName = `${imageIndex + 1}.jpg`;
  const imageDir = `images/${productSlug}`;
  const imagePath = `${imageDir}/${imageFileName}`;

  try {
    // Ensure directory exists
    await Bun.write(`${imageDir}/.gitkeep`, '').catch(() => {});
    
    // Download image
    console.log(`    📥 Downloading image ${imageIndex + 1}/${totalImages}...`);
    await downloadImage(imageUrl, imagePath);

    // Upload image with retry
    console.log(`    📤 Uploading image ${imageIndex + 1}/${totalImages} (${isPrimary ? 'primary' : 'secondary'})...`);
    const uploadResult = await retryWithBackoff(
      () => uploadImage(imagePath, productName, isPrimary),
      3,
      1000
    );

    // Return uploaded URLs
    const uploadedUrls: string[] = [uploadResult.url];
    if (isPrimary && uploadResult.thumbnailUrl) {
      uploadedUrls.push(uploadResult.thumbnailUrl);
    }

    console.log(`    ✅ Successfully uploaded image ${imageIndex + 1}/${totalImages}`);
    return uploadedUrls;
  } catch (error) {
    const errorMsg = error instanceof Error ? error.message : String(error);
    console.error(`    ❌ Failed to process image ${imageIndex + 1}/${totalImages}: ${errorMsg}`);
    
    // Log error
    await logError(productUrl, `Image ${imageIndex + 1} (${imageUrl}): ${errorMsg}`);
    
    // Return empty array to indicate failure
    return [];
  }
}

/**
 * Process a single product - retry only Amazon URLs
 */
async function processProduct(
  product: Product,
  originalProduct: Product,
  productIndex: number,
  totalProducts: number
): Promise<Product> {
  console.log(`\n[${productIndex + 1}/${totalProducts}] Processing: ${product.name.substring(0, 60)}...`);
  
  if (!product.images || product.images.length === 0) {
    console.log(`  ⚠️  No images to process, skipping...`);
    return product;
  }

  // Find which images are still Amazon URLs in the current product
  const amazonUrlsToRetry: { currentIndex: number; amazonUrl: string }[] = [];
  product.images.forEach((url, index) => {
    if (isAmazonMediaUrl(url)) {
      amazonUrlsToRetry.push({ currentIndex: index, amazonUrl: url });
    }
  });

  if (amazonUrlsToRetry.length === 0) {
    console.log(`  ✅ No Amazon URLs to retry, skipping...`);
    return product;
  }

  console.log(`  🔄 Found ${amazonUrlsToRetry.length} Amazon URL(s) to retry`);

  // Get original Amazon URLs from products-final.json
  const originalImages = originalProduct.images || [];
  const productSlug = slugify(product.name);
  const updatedImages = [...product.images];

  // Process each Amazon image
  for (let i = 0; i < amazonUrlsToRetry.length; i++) {
    const amazonUrlEntry = amazonUrlsToRetry[i];
    if (!amazonUrlEntry) continue;
    
    const { currentIndex, amazonUrl } = amazonUrlEntry;
    
    // Try to find this Amazon URL in the original images array
    // We'll match by URL or by position if URLs don't match exactly
    let originalImageUrl = amazonUrl;
    let originalImageIndex = -1;
    
    // First, try to find exact match in original images
    originalImageIndex = originalImages.findIndex(url => url === amazonUrl);
    
    if (originalImageIndex === -1) {
      // If exact match not found, try to match by position
      // This handles cases where the URL might have changed slightly
      if (currentIndex < originalImages.length) {
        const urlAtPosition = originalImages[currentIndex];
        if (urlAtPosition && isAmazonMediaUrl(urlAtPosition)) {
          originalImageUrl = urlAtPosition;
          originalImageIndex = currentIndex;
        }
      }
    } else {
      const foundUrl = originalImages[originalImageIndex];
      if (foundUrl) {
        originalImageUrl = foundUrl;
      }
    }

    if (originalImageIndex === -1 || !isAmazonMediaUrl(originalImageUrl)) {
      console.log(`    ⚠️  Could not find matching original Amazon URL for index ${currentIndex}, skipping...`);
      continue;
    }

    // Determine if this is a primary image (first image in original array)
    const isPrimary = originalImageIndex === 0;
    const totalOriginalImages = originalImages.length;

    const uploadedUrls = await processImage(
      originalImageUrl,
      product.name,
      product.url || '',
      originalImageIndex,
      totalOriginalImages,
      productSlug
    );

    // Replace the Amazon URL with uploaded URLs
    if (uploadedUrls.length > 0) {
      // Replace the Amazon URL with the uploaded URLs
      updatedImages.splice(currentIndex, 1, ...uploadedUrls);
      console.log(`    ✅ Replaced Amazon URL at index ${currentIndex} with ${uploadedUrls.length} uploaded URL(s)`);
      
      // Update indices for remaining Amazon URLs (they shifted)
      for (let j = i + 1; j < amazonUrlsToRetry.length; j++) {
        const nextEntry = amazonUrlsToRetry[j];
        if (nextEntry && nextEntry.currentIndex > currentIndex) {
          nextEntry.currentIndex += uploadedUrls.length - 1;
        }
      }
    } else {
      console.log(`    ⚠️  Failed to upload, keeping original Amazon URL`);
    }

    // Small delay between images to avoid rate limiting
    await Bun.sleep(500);
  }

  // Update product with new image URLs
  const updatedProduct: Product = {
    ...product,
    images: updatedImages,
  };

  console.log(`  ✅ Completed retry: ${amazonUrlsToRetry.length} Amazon URL(s) processed`);
  
  return updatedProduct;
}

/**
 * Main function
 */
async function main() {
  console.log('Starting retry process for products with Amazon image URLs...\n');

  try {
    // Load products from both files
    console.log('Loading products from product-final-final.json...');
    const processedProducts = await Bun.file('product-final-final.json').json() as Product[];
    console.log(`Loaded ${processedProducts.length} processed products\n`);

    console.log('Loading original products from products-final.json...');
    const originalProducts = await Bun.file('products-final.json').json() as Product[];
    console.log(`Loaded ${originalProducts.length} original products\n`);

    // Create a map of original products by URL for quick lookup
    const originalProductsMap = new Map<string, Product>();
    originalProducts.forEach(product => {
      if (product.url) {
        originalProductsMap.set(product.url, product);
      }
    });

    // Find products that still have Amazon URLs
    const productsToRetry: { product: Product; originalProduct: Product; index: number }[] = [];
    
    processedProducts.forEach((product, index) => {
      if (!product.images || product.images.length === 0) return;
      
      const hasAmazonUrls = product.images.some(url => isAmazonMediaUrl(url));
      if (hasAmazonUrls) {
        const originalProduct = originalProductsMap.get(product.url || '');
        if (originalProduct) {
          productsToRetry.push({ product, originalProduct, index });
        } else {
          console.log(`⚠️  Could not find original product for: ${product.name}`);
        }
      }
    });

    console.log(`Found ${productsToRetry.length} products with Amazon URLs to retry\n`);

    if (productsToRetry.length === 0) {
      console.log('No products to retry. All done!');
      return;
    }

    // Process each product
    for (let i = 0; i < productsToRetry.length; i++) {
      const productEntry = productsToRetry[i];
      if (!productEntry) continue;
      
      const { product, originalProduct, index } = productEntry;

      try {
        const updatedProduct = await processProduct(product, originalProduct, i + 1, productsToRetry.length);
        processedProducts[index] = updatedProduct;

        // Save progress after each product
        await saveProgress(processedProducts);
        console.log(`  💾 Progress saved (${i + 1}/${productsToRetry.length} products)`);
      } catch (error) {
        const errorMsg = error instanceof Error ? error.message : String(error);
        console.error(`  ❌ Failed to process product: ${errorMsg}`);
        
        // Log error and continue with next product
        await logError(product.url || '', `Product retry failed: ${errorMsg}`);
        
        // Still save progress even on error to preserve what we've done
        try {
          await saveProgress(processedProducts);
          console.log(`  💾 Progress saved (error occurred but progress preserved)`);
        } catch (saveError) {
          console.error(`  ❌ Failed to save progress: ${saveError}`);
        }
      }

      // Small delay between products
      if (i < productsToRetry.length - 1) {
        await Bun.sleep(1000);
      }
    }

    console.log(`\n✅ All done! Retried ${productsToRetry.length} products`);
    console.log(`Final results saved to product-final-final.json`);
    
    // Check for errors
    const errorFile = Bun.file('image-upload-error.json');
    if (await errorFile.exists()) {
      const errors = await errorFile.json() as UploadError[];
      if (errors.length > 0) {
        console.log(`\n⚠️  ${errors.length} errors occurred. Check image-upload-error.json for details.`);
      }
    }
  } catch (error) {
    console.error('Fatal error:', error);
    process.exit(1);
  }
}

// Run main function
await main();

