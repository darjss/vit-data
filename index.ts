import { getCarouselImages } from "./scrape.ts";
import { chromium } from "playwright";
import type { Browser } from "playwright";

interface Product {
  name: string;
  price: number;
  amount: string;
  images: string[];
  potency?: string;
  benefits?: string;
  how_to_use?: string;
  dailyIntake?: string;
  description?: string;
  ingredients?: string[];
  weightGrams?: number;
  url: string;
  scrapedAt?: string;
  scrapeError?: boolean;
  scrapeErrorMsg?: string;
  imagesScrapedAt?: string;
}

interface Checkpoint {
  lastProcessedIndex: number;
  processedProducts: Product[];
  totalProducts: number;
  startTime: string;
  lastUpdateTime: string;
}


// Rate limiting configuration
const BASE_DELAY_MS = 4000; // 4 seconds base delay
const RANDOM_JITTER_MS = 2000; // 0-2 seconds random jitter
const MAX_BACKOFF_MS = 60000; // Maximum 60 seconds backoff
const INITIAL_BACKOFF_MS = 5000; // Initial backoff on error

class RateLimiter {
  private currentDelay: number = BASE_DELAY_MS;
  private consecutiveErrors: number = 0;
  private lastRequestTime: number = 0;

  /**
   * Calculate delay with random jitter
   */
  private getDelayWithJitter(): number {
    const jitter = Math.random() * RANDOM_JITTER_MS;
    return this.currentDelay + jitter;
  }

  /**
   * Wait before next request (with rate limiting)
   */
  async wait(): Promise<void> {
    const now = Date.now();
    const timeSinceLastRequest = now - this.lastRequestTime;
    const delay = this.getDelayWithJitter();

    // If we've waited long enough, proceed immediately
    if (timeSinceLastRequest >= delay) {
      this.lastRequestTime = Date.now();
      return;
    }

    // Otherwise, wait for the remaining time
    const waitTime = delay - timeSinceLastRequest;
    await new Promise((resolve) => setTimeout(resolve, waitTime));
    this.lastRequestTime = Date.now();
  }

  /**
   * Handle successful request - reset error state
   */
  onSuccess(): void {
    this.consecutiveErrors = 0;
    this.currentDelay = BASE_DELAY_MS;
  }

  /**
   * Handle error - implement exponential backoff
   */
  onError(): void {
    this.consecutiveErrors++;
    // Exponential backoff: 5s, 10s, 20s, 40s, max 60s
    this.currentDelay = Math.min(
      INITIAL_BACKOFF_MS * Math.pow(2, this.consecutiveErrors - 1),
      MAX_BACKOFF_MS
    );
    console.log(
      `Rate limiter: Error detected. Backing off to ${this.currentDelay}ms (consecutive errors: ${this.consecutiveErrors})`
    );
  }

  /**
   * Get current delay (for logging)
   */
  getCurrentDelay(): number {
    return this.currentDelay;
  }
}

/**
 * Load products from products.json
 */
async function loadProducts(): Promise<Product[]> {
  try {
    const file = Bun.file("./products.json");
    const products = (await file.json()) as Product[];
    return products;
  } catch (error) {
    console.error("Failed to load products.json:", error);
    throw error;
  }
}

/**
 * Load checkpoint if it exists
 */
async function loadCheckpoint(): Promise<Checkpoint | null> {
  try {
    const file = Bun.file("./products-checkpoint.json");
    if (await file.exists()) {
      const checkpoint = (await file.json()) as Checkpoint;
      console.log(
        `Found checkpoint: Resuming from product ${checkpoint.lastProcessedIndex + 1}/${checkpoint.totalProducts}`
      );
      return checkpoint;
    }
  } catch (error) {
    console.warn("Could not load checkpoint:", error);
  }
  return null;
}

/**
 * Save checkpoint
 */
async function saveCheckpoint(checkpoint: Checkpoint): Promise<void> {
  try {
    await Bun.write(
      "./products-checkpoint.json",
      JSON.stringify(checkpoint, null, 2)
    );
  } catch (error) {
    console.error("Failed to save checkpoint:", error);
  }
}

/**
 * Save final results
 */
async function saveFinalResults(products: Product[]): Promise<void> {
  try {
    await Bun.write(
      "./products-final.json",
      JSON.stringify(products, null, 2)
    );
    console.log(`\nFinal results saved to products-final.json`);
  } catch (error) {
    console.error("Failed to save final results:", error);
    throw error;
  }
}

/**
 * Process a single product
 */
async function processProduct(
  product: Product,
  index: number,
  total: number,
  rateLimiter: RateLimiter,
  browser: Browser
): Promise<Product> {
  console.log(
    `\n[${index + 1}/${total}] Processing: ${product.name.substring(0, 60)}...`
  );

  // Skip if no URL
  if (!product.url || typeof product.url !== "string") {
    console.log(`  ⚠️  Skipping: No valid URL`);
    return {
      ...product,
      scrapeError: true,
      scrapeErrorMsg: "No valid URL provided",
    };
  }

  // Wait for rate limiting
  await rateLimiter.wait();

  try {
    // Scrape images with shared browser instance
    // Note: browser is passed via closure from main function
    const result = await getCarouselImages(product.url, browser);

    // Update product with new images
    const updatedProduct: Product = {
      ...product,
      images: result.images,
      imagesScrapedAt: new Date().toISOString(),
      scrapeError: false,
    };

    // Remove error fields if they existed
    delete updatedProduct.scrapeErrorMsg;

    console.log(
      `  ✅ Success: Found ${result.images.length} images (delay: ${rateLimiter.getCurrentDelay()}ms)`
    );

    // Mark success in rate limiter
    rateLimiter.onSuccess();

    return updatedProduct;
  } catch (error) {
    const errorMsg =
      error instanceof Error ? error.message : String(error);
    console.error(`  ❌ Error: ${errorMsg}`);

    // Mark error in rate limiter (triggers backoff)
    rateLimiter.onError();

    // Return product with original images and error flag
    return {
      ...product,
      scrapeError: true,
      scrapeErrorMsg: errorMsg,
    };
  }
}

/**
 * Main processing function
 */
async function main() {
  console.log("Starting product image scraping...\n");

  // Load products
  console.log("[main] Loading products from products.json...");
  const products = await loadProducts();
  console.log(`[main] Loaded ${products.length} products from products.json\n`);

  // Load checkpoint if exists
  console.log("[main] Checking for checkpoint file...");
  const checkpoint = await loadCheckpoint();
  let startIndex = 0;
  let processedProducts: Product[] = [];

  if (checkpoint) {
    startIndex = checkpoint.lastProcessedIndex + 1;
    processedProducts = checkpoint.processedProducts;
    console.log(
      `[main] Resuming from index ${startIndex} (${processedProducts.length} already processed)\n`
    );
  } else {
    // Initialize with original products
    console.log("[main] No checkpoint found, starting from beginning\n");
    processedProducts = [...products];
  }

  // Initialize rate limiter
  console.log("[main] Initializing rate limiter...");
  const rateLimiter = new RateLimiter();

  // Create shared browser instance
  console.log("[main] Launching browser...");
  let browser: Browser | null = null;
  try {
    browser = await chromium.launch({
      headless: true,
    });
    console.log("[main] Browser launched successfully\n");
  } catch (error) {
    console.error("[main] Failed to launch browser:", error);
    throw error;
  }

  // Process each product
  const startTime = checkpoint?.startTime || new Date().toISOString();

  for (let i = startIndex; i < products.length; i++) {
    const product = products[i];
    if (!product) continue;

    // Process product
    if (!browser) {
      throw new Error("Browser instance is null");
    }
    
    // Check if browser is still connected
    if (!browser.isConnected()) {
      console.error("[main] Browser disconnected, attempting to relaunch...");
      try {
        browser = await chromium.launch({
          headless: true,
        });
        console.log("[main] Browser relaunched successfully");
      } catch (error) {
        console.error("[main] Failed to relaunch browser:", error);
        throw error;
      }
    }
    
    console.log(`[main] Processing product ${i + 1}/${products.length}...`);
    const updatedProduct = await processProduct(
      product,
      i,
      products.length,
      rateLimiter,
      browser
    );

    // Update in processed products array
    processedProducts[i] = updatedProduct;

    // Save checkpoint after each successful scrape
    const checkpointData: Checkpoint = {
      lastProcessedIndex: i,
      processedProducts: processedProducts,
      totalProducts: products.length,
      startTime: startTime,
      lastUpdateTime: new Date().toISOString(),
    };

    await saveCheckpoint(checkpointData);

    // Log progress
    const successCount = processedProducts.filter(
      (p) => !p.scrapeError
    ).length;
    const errorCount = processedProducts.filter((p) => p.scrapeError).length;
    const progress = ((i + 1) / products.length) * 100;

    console.log(
      `  Progress: ${(i + 1).toString().padStart(4)}/${products.length} (${progress.toFixed(1)}%) | ✅ ${successCount} | ❌ ${errorCount}`
    );
  }

  // Close browser
  console.log("\n[main] Closing browser...");
  if (browser) {
    try {
      await browser.close();
      console.log("[main] Browser closed successfully");
    } catch (error) {
      console.warn("[main] Error closing browser:", error);
    }
  }

  // Save final results
  console.log("\n[main] Processing complete! Saving final results...");
  await saveFinalResults(processedProducts);

  // Clean up checkpoint file
  try {
    await Bun.file("./products-checkpoint.json").unlink();
    console.log("[main] Checkpoint file cleaned up.");
  } catch (error) {
    console.warn("[main] Could not delete checkpoint file:", error);
  }

  // Final summary
  const successCount = processedProducts.filter((p) => !p.scrapeError).length;
  const errorCount = processedProducts.filter((p) => p.scrapeError).length;

  console.log("\n" + "=".repeat(60));
  console.log("FINAL SUMMARY");
  console.log("=".repeat(60));
  console.log(`Total products: ${products.length}`);
  console.log(`✅ Successful: ${successCount}`);
  console.log(`❌ Errors: ${errorCount}`);
  console.log(`Success rate: ${((successCount / products.length) * 100).toFixed(1)}%`);
  console.log("=".repeat(60));
}

// Run main function
if (import.meta.main) {
  main().catch((error) => {
    console.error("Fatal error:", error);
    process.exit(1);
  });
}

