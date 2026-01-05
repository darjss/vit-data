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
 * Process a single image: upload and return uploaded URL(s)
 */
async function processImage(
  imagePath: string,
  productName: string,
  imageIndex: number,
  totalImages: number
): Promise<string[]> {
  const isPrimary = imageIndex === 0;

  try {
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
    
    // Return empty array to indicate failure
    return [];
  }
}

/**
 * Main function
 */
async function main() {
  const productSlug = 'micro-ingredients-vitamin-d3-1000-iu-k2-mk-7-25-mcg-300-softgels';
  const imageDir = `images/${productSlug}`;
  
  console.log(`Starting image re-upload for product: ${productSlug}\n`);

  try {
    // Load the product from product-final-final.json
    console.log('Loading product from product-final-final.json...');
    const products = await Bun.file('product-final-final.json').json() as Product[];
    const product = products.find(p => p.slug === productSlug);
    
    if (!product) {
      throw new Error(`Product with slug ${productSlug} not found`);
    }
    
    console.log(`Found product: ${product.name}\n`);

    // Get all image files from the directory
    const imageFiles: string[] = [];
    for (let i = 1; i <= 20; i++) {
      const imagePath = `${imageDir}/${i}.jpg`;
      const file = Bun.file(imagePath);
      if (await file.exists()) {
        imageFiles.push(imagePath);
      }
    }

    if (imageFiles.length === 0) {
      throw new Error(`No image files found in ${imageDir}`);
    }

    console.log(`Found ${imageFiles.length} image files to upload\n`);

    const updatedImages: string[] = [];

    // Process each image
    for (let i = 0; i < imageFiles.length; i++) {
      const imagePath = imageFiles[i];
      if (!imagePath) continue;

      const uploadedUrls = await processImage(
        imagePath,
        product.name,
        i,
        imageFiles.length
      );

      // Add uploaded URLs to the array
      updatedImages.push(...uploadedUrls);

      // Small delay between images to avoid rate limiting
      if (i < imageFiles.length - 1) {
        await Bun.sleep(500);
      }
    }

    // Update product with new image URLs
    const updatedProduct: Product = {
      ...product,
      images: updatedImages.length > 0 ? updatedImages : product.images,
    };

    console.log(`\n✅ Completed: ${updatedImages.length} URLs uploaded (${imageFiles.length} original images)`);
    
    // Save to new JSON file
    const outputFile = 'product-images-updated.json';
    await Bun.write(outputFile, JSON.stringify([updatedProduct], null, 2));
    console.log(`\n💾 Updated product saved to ${outputFile}`);
    console.log(`\nUpdated image URLs:`);
    updatedImages.forEach((url, index) => {
      console.log(`  ${index + 1}. ${url}`);
    });
    
  } catch (error) {
    console.error('Fatal error:', error);
    process.exit(1);
  }
}

// Run main function
await main();

