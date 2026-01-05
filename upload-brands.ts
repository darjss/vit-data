interface Brand {
  brand: string;
  logo: string | null;
}

interface UploadResponse {
  message: string;
  url: string;
  thumbnailUrl?: string;
}

interface UploadError {
  brand: string;
  error: string;
  timestamp: string;
}

/**
 * Slugify a brand name for directory naming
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
 * Extract file extension from URL
 */
function getFileExtension(url: string): string {
  try {
    // Remove query parameters and hash
    const urlWithoutQuery = url.split('?')[0];
    if (!urlWithoutQuery) return 'jpg';
    
    const urlWithoutParams = urlWithoutQuery.split('#')[0];
    if (!urlWithoutParams) return 'jpg';
    
    // Get the last part after the last dot
    const parts = urlWithoutParams.split('.');
    if (parts.length > 1) {
      const ext = parts[parts.length - 1]?.toLowerCase();
      if (ext) {
        // Validate extension (common image formats)
        const validExtensions = ['jpg', 'jpeg', 'png', 'gif', 'svg', 'webp', 'bmp', 'ico'];
        if (validExtensions.includes(ext)) {
          return ext;
        }
      }
    }
  } catch (e) {
    // If parsing fails, default to jpg
  }
  // Default to jpg if no extension found
  return 'jpg';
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
 * Upload brand logo to API
 */
async function uploadBrandLogo(
  imagePath: string,
  brandName: string
): Promise<UploadResponse> {
  const file = Bun.file(imagePath);
  if (!(await file.exists())) {
    throw new Error(`Image file not found: ${imagePath}`);
  }

  const formData = new FormData();
  formData.append('image', file);
  formData.append('brandName', brandName);

  const response = await fetch('https://api.vitstore.dev/upload/brands', {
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
 * Log error to brand-upload-error.json
 */
async function logError(brand: string, error: string): Promise<void> {
  const errorEntry: UploadError = {
    brand,
    error,
    timestamp: new Date().toISOString(),
  };

  let errors: UploadError[] = [];
  
  // Try to read existing errors
  try {
    const errorFile = Bun.file('brand-upload-error.json');
    if (await errorFile.exists()) {
      errors = await errorFile.json();
    }
  } catch (e) {
    // If file doesn't exist or is invalid, start fresh
    errors = [];
  }

  errors.push(errorEntry);
  await Bun.write('brand-upload-error.json', JSON.stringify(errors, null, 2));
}

/**
 * Save progress to brands-final.json
 */
async function saveProgress(brands: Brand[]): Promise<void> {
  await Bun.write('brands-final.json', JSON.stringify(brands, null, 2));
}

/**
 * Check if logo URL is already on CDN domain
 */
function isAlreadyOnCDN(logoUrl: string | null): boolean {
  if (!logoUrl) return false;
  // Don't consider URLs with "null" as already uploaded - they need to be re-uploaded
  if (logoUrl.includes('/null.')) return false;
  return logoUrl.startsWith('https://cdn.darjs.dev/') || logoUrl.startsWith('http://cdn.darjs.dev/');
}

/**
 * Process a single brand: download, upload, and return updated brand
 */
async function processBrand(
  brand: Brand,
  brandIndex: number,
  totalBrands: number
): Promise<Brand> {
  console.log(`\n[${brandIndex + 1}/${totalBrands}] Processing: ${brand.brand}`);
  
  // Skip if no logo
  if (!brand.logo) {
    console.log(`  ⚠️  No logo URL, skipping...`);
    return brand;
  }

  const brandSlug = slugify(brand.brand);
  const fileExtension = getFileExtension(brand.logo);
  const logoFileName = `logo.${fileExtension}`;
  const logoDir = `brand-logos/${brandSlug}`;
  const logoPath = `${logoDir}/${logoFileName}`;

  try {
    // Ensure directory exists
    await Bun.write(`${logoDir}/.gitkeep`, '').catch(() => {});
    
    // Download logo
    console.log(`  📥 Downloading logo...`);
    await downloadImage(brand.logo, logoPath);

    // Upload logo with retry
    console.log(`  📤 Uploading logo...`);
    const uploadResult = await retryWithBackoff(
      () => uploadBrandLogo(logoPath, brand.brand),
      3,
      1000
    );

    console.log(`  ✅ Successfully uploaded logo`);
    
    // Return updated brand with new logo URL
    return {
      ...brand,
      logo: uploadResult.url,
    };
  } catch (error) {
    const errorMsg = error instanceof Error ? error.message : String(error);
    console.error(`  ❌ Failed to process brand: ${errorMsg}`);
    
    // Log error
    await logError(brand.brand, errorMsg);
    
    // Return brand as-is (keep original logo URL)
    return brand;
  }
}

/**
 * Main function
 */
async function main() {
  console.log('Starting brand logo download and upload process...\n');

  try {
    // Always load from original source file
    console.log('Loading brands from brand-logos.json...');
    const brands = await Bun.file('brand-logos.json').json() as Brand[];
    console.log(`Loaded ${brands.length} brands\n`);
    console.log('⚠️  REDO MODE: Will re-upload ALL brands, ignoring existing CDN status...\n');

    const processedBrands: Brand[] = [];

    // Process each brand - redo all of them
    for (let i = 0; i < brands.length; i++) {
      const brand = brands[i];
      if (!brand) continue;

      // Use original logo URL from brand-logos.json
      try {
        const updatedBrand = await processBrand(brand, i, brands.length);
        processedBrands.push(updatedBrand);

        // Save progress after each brand (including skipped ones)
        await saveProgress(processedBrands);
        const uploadedCount = processedBrands.filter(b => b.logo && isAlreadyOnCDN(b.logo)).length;
        console.log(`  💾 Progress saved (${processedBrands.length}/${brands.length} brands, ${uploadedCount} uploaded)`);
      } catch (error) {
        const errorMsg = error instanceof Error ? error.message : String(error);
        console.error(`  ❌ Failed to process brand: ${errorMsg}`);
        
        // Log error and continue with next brand
        await logError(brand.brand, `Brand processing failed: ${errorMsg}`);
        
        // Add brand as-is to maintain order (will retry on next run)
        processedBrands.push(brand);
        await saveProgress(processedBrands);
      }

      // Small delay between brands
      if (i < brands.length - 1) {
        await Bun.sleep(1000);
      }
    }

    const uploadedCount = processedBrands.filter(b => b.logo && isAlreadyOnCDN(b.logo)).length;
    const skippedCount = processedBrands.filter(b => !b.logo).length;
    
    console.log(`\n✅ All done! Processed ${processedBrands.length} brands`);
    console.log(`  - ${uploadedCount} brands successfully uploaded to CDN`);
    console.log(`  - ${skippedCount} brands with no logo (skipped)`);
    console.log(`Final results saved to brands-final.json`);
    
    // Check for errors
    const errorFile = Bun.file('brand-upload-error.json');
    if (await errorFile.exists()) {
      const errors = await errorFile.json() as UploadError[];
      if (errors.length > 0) {
        console.log(`\n⚠️  ${errors.length} errors occurred. Check brand-upload-error.json for details.`);
      }
    }
  } catch (error) {
    console.error('Fatal error:', error);
    process.exit(1);
  }
}

// Run main function
await main();

