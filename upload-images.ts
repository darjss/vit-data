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
export function slugify(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, '') // Remove special characters
    .replace(/[\s_-]+/g, '-') // Replace spaces, underscores, and multiple hyphens with single hyphen
    .replace(/^-+|-+$/g, ''); // Remove leading/trailing hyphens
}

/**
 * Retry a function with exponential backoff
 */
export async function retryWithBackoff<T>(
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
export async function downloadImage(imageUrl: string, savePath: string): Promise<void> {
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
export async function uploadImage(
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
export async function logError(productUrl: string, error: string): Promise<void> {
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
export async function saveProgress(products: Product[]): Promise<void> {
  await Bun.write('product-final-final.json', JSON.stringify(products, null, 2));
}

/**
 * Process a single image: download, upload, and return uploaded URL(s)
 */
export async function processImage(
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
 * Process a single product
 */
async function processProduct(
  product: Product,
  productIndex: number,
  totalProducts: number
): Promise<Product> {
  console.log(`\n[${productIndex + 1}/${totalProducts}] Processing: ${product.name.substring(0, 60)}...`);
  
  if (!product.images || product.images.length === 0) {
    console.log(`  ⚠️  No images to process, skipping...`);
    return product;
  }

  const productSlug = slugify(product.name);
  const updatedImages: string[] = [];

  // Process each image
  for (let i = 0; i < product.images.length; i++) {
    const imageUrl = product.images[i];
    if (!imageUrl) continue;

    const uploadedUrls = await processImage(
      imageUrl,
      product.name,
      product.url || '',
      i,
      product.images.length,
      productSlug
    );

    // Add uploaded URLs to the array
    updatedImages.push(...uploadedUrls);

    // Small delay between images to avoid rate limiting
    if (i < product.images.length - 1) {
      await Bun.sleep(500);
    }
  }

  // Update product with new image URLs
  const updatedProduct: Product = {
    ...product,
    images: updatedImages.length > 0 ? updatedImages : product.images,
  };

  console.log(`  ✅ Completed: ${updatedImages.length} URLs uploaded (${product.images.length} original images)`);
  
  return updatedProduct;
}

/**
 * Main function
 */
async function main() {
  console.log('Starting image download and upload process...\n');

  try {
    // Load products
    console.log('Loading products from products-final.json...');
    const products = await Bun.file('products-final.json').json() as Product[];
    console.log(`Loaded ${products.length} products\n`);

    // Initialize progress file with empty array if it doesn't exist
    const progressFile = Bun.file('product-final-final.json');
    let processedProducts: Product[] = [];
    
    if (await progressFile.exists()) {
      try {
        processedProducts = await progressFile.json();
        console.log(`Found existing progress file with ${processedProducts.length} products`);
        console.log('Continuing from where we left off...\n');
      } catch (e) {
        console.log('Existing progress file is invalid, starting fresh...\n');
        processedProducts = [];
      }
    }

    // Process each product
    for (let i = processedProducts.length; i < products.length; i++) {
      const product = products[i];
      if (!product) continue;

      try {
        const updatedProduct = await processProduct(product, i, products.length);
        processedProducts.push(updatedProduct);

        // Save progress after each product
        await saveProgress(processedProducts);
        console.log(`  💾 Progress saved (${processedProducts.length}/${products.length} products)`);
      } catch (error) {
        const errorMsg = error instanceof Error ? error.message : String(error);
        console.error(`  ❌ Failed to process product: ${errorMsg}`);
        
        // Log error and continue with next product
        await logError(product.url || '', `Product processing failed: ${errorMsg}`);
        
        // Add product as-is to maintain order
        processedProducts.push(product);
        await saveProgress(processedProducts);
      }

      // Small delay between products
      if (i < products.length - 1) {
        await Bun.sleep(1000);
      }
    }

    console.log(`\n✅ All done! Processed ${processedProducts.length} products`);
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

