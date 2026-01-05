import { serve } from "bun";
import { firecrawl } from "./firecrawl";
import { getCarouselImages } from "./scrape";
import { chromium } from "playwright";
import { processImage } from "./upload-images";
import { translate, type Product as TranslateProduct } from "./translate";

const PORT = 3000;

// Types
interface TranslatedProduct {
  name: string;
  price: number;
  amount: string;
  images: string[];
  potency: string;
  benefits: string;
  how_to_use: string;
  servingSize: string;
  description: string;
  ingredients: string[];
  weightGrams: number;
  url: string;
  brand?: string;
  slug?: string;
}

interface OriginalProduct {
  name: string;
  price: number;
  brand: string;
}

interface SearchResult {
  title: string;
  url: string;
  description?: string;
}

// Type for extracted Amazon product data
interface ExtractedAmazonProduct {
  name: string;
  amount: string;
  potency: string;
  benefits: string;
  how_to_use: string;
  servingSize: string;
  description: string;
  ingredients: string[];
  weightGrams: number;
  brand: string;
}

// Function to extract product data from Amazon URL using Firecrawl
async function extractProductFromAmazon(amazonUrl: string): Promise<ExtractedAmazonProduct | null> {
  try {
    console.log(`[Extract] Extracting product data from: ${amazonUrl}`);
    
    const result = await firecrawl.extract({
      urls: [amazonUrl],
      prompt: `Extract all product information from this Amazon product page. 
        Get the full product name, amount/quantity, potency/strength, benefits, 
        usage instructions, serving size, full description, all ingredients as an array, 
        weight in grams, and brand name.
        For ingredients, split them into individual items in an array.
        For weight, convert to grams if given in other units (1oz = 28.35g, 1lb = 453.6g).
        Return as JSON with these exact fields: name, amount, potency, benefits, how_to_use, servingSize, description, ingredients (array), weightGrams (number), brand`,
    });

    console.log(`[Extract] Raw result:`, JSON.stringify(result, null, 2));

    if (result && result.data && Array.isArray(result.data) && result.data.length > 0) {
      const extracted = result.data[0] as ExtractedAmazonProduct;
      console.log(`[Extract] Successfully extracted product: ${extracted?.name}`);
      return extracted;
    }

    console.log(`[Extract] No data extracted`);
    return null;
  } catch (error) {
    console.error(`[Extract] Error extracting product:`, error);
    return null;
  }
}

// Store for tracking product review status - now persisted to JSON
let productReviewStatus: Record<string, {
  status: 'ok' | 'marked-wrong' | 'processing' | 'pending-review';
  searchResults?: SearchResult[];
  selectedUrl?: string;
  oldData?: TranslatedProduct;
  newData?: TranslatedProduct;
}> = {};

// Load review status from JSON file on startup
const loadReviewStatus = async () => {
  try {
    const file = Bun.file('product-review-status.json');
    if (await file.exists()) {
      productReviewStatus = await file.json();
    }
  } catch (error) {
    console.error('Error loading review status:', error);
    productReviewStatus = {};
  }
};

// Save review status to JSON file
const saveReviewStatus = async () => {
  try {
    await Bun.write('product-review-status.json', JSON.stringify(productReviewStatus, null, 2));
  } catch (error) {
    console.error('Error saving review status:', error);
  }
};

// Initialize review status on startup
await loadReviewStatus();

// Helper to add CORS headers
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

const jsonResponse = (data: any, status = 200) => {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", ...corsHeaders },
  });
};

serve({
  port: PORT,
  async fetch(req) {
    const url = new URL(req.url);

    // Handle CORS preflight
    if (req.method === "OPTIONS") {
      return new Response(null, { headers: corsHeaders });
    }

    // API route: Get all products from products-translated-final-final.json
    if (url.pathname === "/api/products" && req.method === "GET") {
      try {
        const products = await Bun.file("products-translated-final-final.json").json() as TranslatedProduct[];
        
        // Add review status to each product
        const productsWithStatus = products.map((product, index) => ({
          ...product,
          index,
          reviewStatus: productReviewStatus[product.slug || '']?.status || 'ok',
        }));
        
        return jsonResponse(productsWithStatus);
      } catch (error) {
        console.error("Error reading products:", error);
        return jsonResponse({ error: "Failed to read products" }, 500);
      }
    }

    // API route: Get single product by slug
    if (url.pathname.startsWith("/api/products/") && req.method === "GET" && !url.pathname.includes("/search")) {
      try {
        const slug = url.pathname.split("/api/products/")[1]?.split("/")[0];
        if (!slug) {
          return jsonResponse({ error: "Slug required" }, 400);
        }

        const products = await Bun.file("products-translated-final-final.json").json() as TranslatedProduct[];
        const product = products.find(p => p.slug === slug);
        
        if (!product) {
          return jsonResponse({ error: "Product not found" }, 404);
        }

        // Find original product name from products folder
        let originalName = product.name;
        try {
          const allOriginals = await Bun.file("products/filtered.json").json() as OriginalProduct[];
          const original = allOriginals.find(p => 
            p.name.toLowerCase().includes(product.name.toLowerCase().slice(0, 30)) ||
            product.name.toLowerCase().includes(p.name.toLowerCase().slice(0, 30))
          );
          if (original) {
            originalName = original.name;
          }
        } catch (e) {
          // Ignore - use product name as fallback
        }

        const reviewStatus = productReviewStatus[slug];
        
        return jsonResponse({
          ...product,
          originalName,
          reviewStatus: reviewStatus?.status || 'ok',
          searchResults: reviewStatus?.searchResults,
          newData: reviewStatus?.newData,
        });
      } catch (error) {
        console.error("Error reading product:", error);
        return jsonResponse({ error: "Failed to read product" }, 500);
      }
    }

    // API route: Mark product as wrong
    if (url.pathname.match(/^\/api\/products\/[^/]+\/mark-wrong$/) && req.method === "POST") {
      try {
        const slug = url.pathname.split("/api/products/")[1]?.split("/")[0];
        if (!slug) {
          return jsonResponse({ error: "Slug required" }, 400);
        }

        productReviewStatus[slug] = {
          status: 'marked-wrong',
        };
        await saveReviewStatus();

        return jsonResponse({ success: true, slug, status: 'marked-wrong' });
      } catch (error) {
        console.error("Error marking product:", error);
        return jsonResponse({ error: "Failed to mark product" }, 500);
      }
    }

    // API route: Search Amazon for product
    if (url.pathname === "/api/search" && req.method === "GET") {
      try {
        const query = url.searchParams.get("q");
        if (!query) {
          return jsonResponse({ error: "Query parameter 'q' required" }, 400);
        }

        console.log(`Searching Amazon for: ${query}`);
        
        const result = await firecrawl.search(`amazon ${query}`, {
          limit: 3,
        });
        
        if (!result) {
          console.error("No result from firecrawl.search");
          return jsonResponse({ results: [] });
        }
        
        console.log("Full search result:", JSON.stringify(result, null, 2));

        const webResults = (result as any).web || [];
        console.log(`Found ${webResults.length} web results`);
        
        const amazonResults = webResults.filter((item: any) => item.url?.includes("amazon.com"));
        console.log(`Found ${amazonResults.length} Amazon results`);

        const searchResults: SearchResult[] = amazonResults.map((item: any) => ({
          title: item.title || "",
          url: item.url || "",
          description: item.description || "",
        }));

        return jsonResponse({ results: searchResults });
      } catch (error) {
        console.error("Error searching:", error instanceof Error ? error.message : String(error));
        return jsonResponse({ error: "Search failed" }, 500);
      }
    }

    // API route: Select search result and start re-processing
    if (url.pathname.match(/^\/api\/products\/[^/]+\/select$/) && req.method === "POST") {
      try {
        const slug = url.pathname.split("/api/products/")[1]?.split("/")[0];
        if (!slug) {
          return jsonResponse({ error: "Slug required" }, 400);
        }

        const { url: selectedUrl } = await req.json() as { url: string };
        if (!selectedUrl) {
          return jsonResponse({ error: "URL required" }, 400);
        }

        // Update status to processing
        const existingStatus = productReviewStatus[slug] || { status: 'ok' as const };
        productReviewStatus[slug] = {
          ...existingStatus,
          status: 'processing',
          selectedUrl,
        };
        await saveReviewStatus();

        // Get current product data
        const products = await Bun.file("products-translated-final-final.json").json() as TranslatedProduct[];
        const productIndex = products.findIndex(p => p.slug === slug);
        const oldProduct = products[productIndex];

        if (!oldProduct) {
          return jsonResponse({ error: "Product not found" }, 404);
        }

        // Store old data for comparison
        productReviewStatus[slug] = {
          ...productReviewStatus[slug],
          oldData: oldProduct,
        };
        await saveReviewStatus();

        // Start processing in background (don't await)
        processProductInBackground(slug, selectedUrl, productIndex, products);

        return jsonResponse({ 
          success: true, 
          slug, 
          status: 'processing',
          message: 'Processing started. Poll /api/products/:slug for updates.'
        });
      } catch (error) {
        console.error("Error selecting result:", error);
        return jsonResponse({ error: "Failed to start processing" }, 500);
      }
    }

    // API route: Confirm new data and save
    if (url.pathname.match(/^\/api\/products\/[^/]+\/confirm$/) && req.method === "POST") {
      try {
        const slug = url.pathname.split("/api/products/")[1]?.split("/")[0];
        if (!slug) {
          return jsonResponse({ error: "Slug required" }, 400);
        }

        const reviewStatus = productReviewStatus[slug];
        if (!reviewStatus?.newData) {
          return jsonResponse({ error: "No new data to confirm" }, 400);
        }

        // Update the product directly in the main JSON file
        const products = await Bun.file("products-translated-final-final.json").json() as TranslatedProduct[];
        const productIndex = products.findIndex(p => p.slug === slug);
        
        if (productIndex >= 0) {
          products[productIndex] = reviewStatus.newData;
        } else {
          products.push(reviewStatus.newData);
        }
        
        await Bun.write("products-translated-final-final.json", JSON.stringify(products, null, 2));

        // Clear review status
        delete productReviewStatus[slug];
        await saveReviewStatus();

        return jsonResponse({ success: true, message: "Product updated successfully" });
      } catch (error) {
        console.error("Error confirming:", error);
        return jsonResponse({ error: "Failed to confirm" }, 500);
      }
    }

    // API route: Reject new data
    if (url.pathname.match(/^\/api\/products\/[^/]+\/reject$/) && req.method === "POST") {
      try {
        const slug = url.pathname.split("/api/products/")[1]?.split("/")[0];
        if (!slug) {
          return jsonResponse({ error: "Slug required" }, 400);
        }

        // Clear review status
        delete productReviewStatus[slug];
        await saveReviewStatus();

        return jsonResponse({ success: true, message: "Changes rejected" });
      } catch (error) {
        console.error("Error rejecting:", error);
        return jsonResponse({ error: "Failed to reject" }, 500);
      }
    }

    // API route: Retry failed process
    if (url.pathname.match(/^\/api\/products\/[^/]+\/retry$/) && req.method === "POST") {
      try {
        const slug = url.pathname.split("/api/products/")[1]?.split("/")[0];
        if (!slug) {
          return jsonResponse({ error: "Slug required" }, 400);
        }

        // Get current product data
        const products = await Bun.file("products-translated-final-final.json").json() as TranslatedProduct[];
        const productIndex = products.findIndex(p => p.slug === slug);
        const product = products[productIndex];

        if (!product) {
          return jsonResponse({ error: "Product not found" }, 404);
        }

        // Get existing review status to check if there's a selected URL from previous attempt
        const existingStatus = productReviewStatus[slug];
        let selectedUrl = product.url;

        if (existingStatus?.selectedUrl) {
          selectedUrl = existingStatus.selectedUrl;
        } else if (existingStatus?.searchResults && existingStatus.searchResults.length > 0) {
          // Use the first search result if available
          selectedUrl = existingStatus.searchResults[0]?.url || product.url;
        } else {
          // Fallback to current product URL if no search results available
          selectedUrl = product.url;
        }

        // Update status to processing
        productReviewStatus[slug] = {
          ...existingStatus,
          status: 'processing',
          selectedUrl,
        };
        await saveReviewStatus();

        // Start processing in background (don't await)
        processProductInBackground(slug, selectedUrl, productIndex, products);

        return jsonResponse({ 
          success: true, 
          slug, 
          status: 'processing',
          message: 'Retry started. Poll /api/products/:slug for updates.'
        });
      } catch (error) {
        console.error("Error retrying process:", error);
        return jsonResponse({ error: "Failed to start retry" }, 500);
      }
    }

    // API route: Get process status
    if (url.pathname.match(/^\/api\/products\/[^/]+\/status$/) && req.method === "GET") {
      try {
        const slug = url.pathname.split("/api/products/")[1]?.split("/")[0];
        if (!slug) {
          return jsonResponse({ error: "Slug required" }, 400);
        }

        const status = monitor.getProcessStatus(slug);
        const reviewStatus = productReviewStatus[slug];
        
        return jsonResponse({
          processStatus: status,
          reviewStatus: reviewStatus,
        });
      } catch (error) {
        console.error("Error getting status:", error);
        return jsonResponse({ error: "Failed to get status" }, 500);
      }
    }

    // API route: Delete product
    if (url.pathname.match(/^\/api\/products\/[^/]+\/delete$/) && req.method === "DELETE") {
      try {
        const slug = url.pathname.split("/api/products/")[1]?.split("/")[0];
        if (!slug) {
          return jsonResponse({ error: "Slug required" }, 400);
        }

        // Load products and remove the one with matching slug
        const products = await Bun.file("products-translated-final-final.json").json() as TranslatedProduct[];
        const filteredProducts = products.filter(p => p.slug !== slug);
        
        if (filteredProducts.length === products.length) {
          return jsonResponse({ error: "Product not found" }, 404);
        }

        // Save updated products back to the main file
        await Bun.write("products-translated-final-final.json", JSON.stringify(filteredProducts, null, 2));

        // Also remove from review status
        delete productReviewStatus[slug];
        await saveReviewStatus();

        return jsonResponse({ success: true, message: "Product deleted successfully" });
      } catch (error) {
        console.error("Error deleting product:", error);
        return jsonResponse({ error: "Failed to delete product" }, 500);
      }
    }

    // API route: Get image previews for search results
    if (url.pathname === "/api/preview-images" && req.method === "GET") {
      try {
        const targetUrl = url.searchParams.get("url");
        if (!targetUrl) {
          return jsonResponse({ error: "URL parameter required" }, 400);
        }

        console.log(`Getting image previews for: ${targetUrl}`);
        
        // Launch browser to scrape images from the page
        const browser = await chromium.launch({ 
          headless: true,
          args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu']
        });
        
        try {
          const page = await browser.newPage();
          await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
          
          // Get all images from the page
          const images = await page.evaluate(() => {
            // @ts-ignore - document is available in browser context
            const imgElements = document.querySelectorAll('img');
            const imgUrls: string[] = [];
            
            imgElements.forEach((img: any) => {
              const src = img.getAttribute('src');
              if (src && src.startsWith('http') && !src.includes('data:')) {
                imgUrls.push(src);
              }
            });
            
            return imgUrls.slice(0, 4); // Limit to first 4 images
          });
          
          return jsonResponse({ images });
        } finally {
          await browser.close();
        }
      } catch (error) {
        console.error("Error getting image previews:", error);
        return jsonResponse({ images: [] }); // Return empty array on error
      }
    }

    // API route: Get images from repeated-images.json
    if (url.pathname === "/api/images") {
      try {
        const images = await Bun.file("repeated-images.json").json();
        return new Response(JSON.stringify(images), {
          headers: { "Content-Type": "application/json" },
        });
      } catch (error) {
        console.error("Error reading repeated-images.json:", error);
        return new Response(
          JSON.stringify({ error: "Failed to read images" }),
          { status: 500, headers: { "Content-Type": "application/json" } }
        );
      }
    }

    // API route: Delete selected images from products-final.json
    if (url.pathname === "/api/delete" && req.method === "POST") {
      try {
        const { images: imagesToDelete } = await req.json() as { images: string[] };
        
        if (!Array.isArray(imagesToDelete) || imagesToDelete.length === 0) {
          return new Response(
            JSON.stringify({ error: "Invalid request: images array required" }),
            { status: 400, headers: { "Content-Type": "application/json" } }
          );
        }

        // Read products
        const products = await Bun.file("products-final.json").json();

        // Filter out selected images from each product's images array
        const updatedProducts = products.map((product: any) => ({
          ...product,
          images: product.images.filter(
            (img: string) => !imagesToDelete.includes(img)
          ),
        }));

        // Write updated products back to file
        await Bun.write(
          "products-final.json",
          JSON.stringify(updatedProducts, null, 2)
        );

        return new Response(
          JSON.stringify({ 
            success: true, 
            deleted: imagesToDelete.length,
            productsUpdated: updatedProducts.length 
          }),
          { headers: { "Content-Type": "application/json" } }
        );
      } catch (error) {
        console.error("Error deleting images:", error);
        return new Response(
          JSON.stringify({ error: "Failed to delete images" }),
          { status: 500, headers: { "Content-Type": "application/json" } }
        );
      }
    }

    // Serve static files or SPA entry point
    if (url.pathname === "/" || url.pathname.startsWith("/src/")) {
      // Serve index.html for root and SPA routing
      if (url.pathname === "/" || !url.pathname.includes(".")) {
        const html = await Bun.file("index.html").text();
        return new Response(html, {
          headers: { "Content-Type": "text/html" },
        });
      }

      // Serve source files (for development)
      try {
        const file = Bun.file(url.pathname.slice(1));
        if (await file.exists()) {
          return new Response(file);
        }
      } catch (error) {
        // Fall through to 404
      }
    }

    // Serve bundled JS file
    if (url.pathname === "/app.js") {
      try {
        const bundle = await Bun.build({
          entrypoints: ["./src/client.tsx"],
          target: "browser",
          format: "esm",
          minify: false,
        });

        if (!bundle.success) {
          console.error("Build failed:", bundle.logs);
          return new Response("Build failed", { status: 500 });
        }

        // Read the generated bundle
        const output = bundle.outputs[0];
        if (!output) {
          return new Response("No bundle output", { status: 500 });
        }
        const text = await output.text();
        return new Response(text, {
          headers: { "Content-Type": "application/javascript" },
        });
      } catch (error) {
        console.error("Error bundling:", error);
        return new Response("Bundle error", { status: 500 });
      }
    }

    // 404 for other routes
    return new Response("Not Found", { status: 404 });
  },
});

// Helper functions for robust processing
async function retryWithBackoff<T>(
  fn: () => Promise<T>, 
  maxRetries = 3, 
  baseDelay = 1000,
  timeoutMs = 30000
): Promise<T> {
  let lastError: Error | null = null;
  
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      console.log(`[Retry] Attempt ${attempt + 1}/${maxRetries + 1}`);
      
      // Create a timeout promise
      const timeoutPromise = new Promise<never>((_, reject) => {
        setTimeout(() => reject(new Error(`Operation timed out after ${timeoutMs}ms`)), timeoutMs);
      });
      
      // Race between the actual operation and timeout
      const result = await Promise.race([
        fn(),
        timeoutPromise
      ]);
      
      console.log(`[Retry] Success on attempt ${attempt + 1}`);
      return result;
    } catch (error) {
      lastError = error as Error;
      console.error(`[Retry] Attempt ${attempt + 1} failed:`, error);
      
      if (attempt === maxRetries) {
        throw error;
      }
      
      // Exponential backoff with jitter
      const delay = baseDelay * Math.pow(2, attempt) + Math.random() * 1000;
      console.log(`[Retry] Waiting ${Math.round(delay)}ms before next attempt`);
      await new Promise(resolve => setTimeout(resolve, delay));
    }
  }
  
  throw lastError;
}

// Circuit breaker for external API calls
class CircuitBreaker {
  private failures = 0;
  private lastFailureTime = 0;
  private state: 'closed' | 'open' | 'half-open' = 'closed';
  private readonly failureThreshold = 5;
  private readonly resetTimeout = 60000; // 1 minute
  
  async execute<T>(fn: () => Promise<T>): Promise<T> {
    if (this.state === 'open') {
      if (Date.now() - this.lastFailureTime > this.resetTimeout) {
        this.state = 'half-open';
        console.log('[CircuitBreaker] State changed to half-open');
      } else {
        throw new Error('Circuit breaker is open');
      }
    }
    
    try {
      const result = await fn();
      if (this.state === 'half-open') {
        this.state = 'closed';
        this.failures = 0;
        console.log('[CircuitBreaker] State changed to closed');
      }
      return result;
    } catch (error) {
      this.failures++;
      this.lastFailureTime = Date.now();
      
      if (this.failures >= this.failureThreshold) {
        this.state = 'open';
        console.log('[CircuitBreaker] State changed to open');
      }
      
      throw error;
    }
  }
}



// Enhanced logging and monitoring
class ProcessMonitor {
  private static instance: ProcessMonitor;
  private processMetrics = new Map<string, {
    startTime: number;
    steps: Record<string, { startTime: number; endTime?: number; status: 'success' | 'failed' | 'in_progress'; error?: string }>;
  }>();

  static getInstance(): ProcessMonitor {
    if (!ProcessMonitor.instance) {
      ProcessMonitor.instance = new ProcessMonitor();
    }
    return ProcessMonitor.instance;
  }

  startProcess(slug: string) {
    this.processMetrics.set(slug, {
      startTime: Date.now(),
      steps: {}
    });
    console.log(`[Monitor] Started process for ${slug}`);
  }

  startStep(slug: string, stepName: string) {
    const process = this.processMetrics.get(slug);
    if (process) {
      process.steps[stepName] = {
        startTime: Date.now(),
        status: 'in_progress'
      };
      console.log(`[Monitor] ${slug}: Started step "${stepName}"`);
    }
  }

  endStep(slug: string, stepName: string, status: 'success' | 'failed', error?: string) {
    const process = this.processMetrics.get(slug);
    if (process) {
      const step = process.steps[stepName];
      if (step) {
        step.endTime = Date.now();
        step.status = status;
        step.error = error;
        const duration = step.endTime - step.startTime;
        console.log(`[Monitor] ${slug}: Completed step "${stepName}" - ${status} (${duration}ms)`);
      }
    }
  }

  endProcess(slug: string, status: 'success' | 'failed') {
    const process = this.processMetrics.get(slug);
    if (process) {
      const totalDuration = Date.now() - process.startTime;
      console.log(`[Monitor] ${slug}: Process completed - ${status} (${totalDuration}ms)`);
      
      // Log step summary
      const stepSummary = Object.entries(process.steps).map(([name, step]) => 
        `${name}: ${step.status} (${step.endTime! - step.startTime}ms)`
      ).join(', ');
      console.log(`[Monitor] ${slug}: Step summary - ${stepSummary}`);
      
      // Keep metrics for 1 hour for debugging
      setTimeout(() => {
        this.processMetrics.delete(slug);
      }, 3600000);
    }
  }

  getProcessStatus(slug: string) {
    const process = this.processMetrics.get(slug);
    if (!process) return null;

    return {
      duration: Date.now() - process.startTime,
      steps: Object.fromEntries(
        Object.entries(process.steps).map(([name, step]) => [
          name,
          {
            status: step.status,
            duration: step.endTime ? step.endTime - step.startTime : Date.now() - step.startTime,
            error: step.error
          }
        ])
      )
    };
  }
}

const monitor = ProcessMonitor.getInstance();

// Background processing function
async function processProductInBackground(
  slug: string, 
  selectedUrl: string, 
  productIndex: number,
  products: TranslatedProduct[]
) {
  const oldProduct = products[productIndex];
  if (!oldProduct) return;

  monitor.startProcess(slug);

  try {
    console.log(`[BG Process] Starting for ${slug} with URL: ${selectedUrl}`);
    
    // Step 1: Extract product data from Amazon using Firecrawl
    monitor.startStep(slug, 'data_extraction');
    console.log(`[BG Process] Step 1: Extracting product data from Amazon...`);
    let extractedData: ExtractedAmazonProduct | null = null;
    
    try {
      extractedData = await retryWithBackoff(async () => {
        const result = await extractProductFromAmazon(selectedUrl);
        if (!result) {
          throw new Error("No data extracted from Amazon page");
        }
        return result;
      }, 3, 2000, 60000); // 3 retries, 2s base delay, 60s timeout
      
      monitor.endStep(slug, 'data_extraction', 'success');
      console.log(`[BG Process] Extracted product name: ${extractedData?.name}`);
    } catch (error) {
      monitor.endStep(slug, 'data_extraction', 'failed', error instanceof Error ? error.message : String(error));
      console.error(`[BG Process] Data extraction failed:`, error);
      // Continue with old data if extraction fails
    }
    
    // Step 2: Scrape images from Amazon with retry logic
    monitor.startStep(slug, 'image_scraping');
    console.log(`[BG Process] Step 2: Scraping images...`);
    let images: string[] = [];
    
    try {
      const result = await retryWithBackoff(async () => {


          const scrapeResult = await getCarouselImages(selectedUrl);
          return scrapeResult;
        
      }, 3, 2000, 45000); // 3 retries, 2s base delay, 45s timeout
      
      images = result.images;
      monitor.endStep(slug, 'image_scraping', 'success');
      console.log(`[BG Process] Found ${images.length} images`);
    } catch (error) {
      monitor.endStep(slug, 'image_scraping', 'failed', error instanceof Error ? error.message : String(error));
      console.error(`[BG Process] Image scrape failed after retries:`, error);
      images = oldProduct.images; // Keep old images on failure
    }

    // Step 3: Upload images to CDN using upload-images.ts functions
    monitor.startStep(slug, 'image_upload');
    console.log(`[BG Process] Step 3: Uploading images...`);
    const uploadedImages: string[] = [];
    let successfulUploads = 0;
    let failedUploads = 0;
    
    // Use the new product name for image uploads if available
    const productNameForUpload = extractedData?.name || oldProduct.name;
    
    // Process images in batches to avoid overwhelming the CDN
    const batchSize = 3;
    const maxImages = Math.min(images.length, 10);
    
    for (let batchStart = 0; batchStart < maxImages; batchStart += batchSize) {
      const batchEnd = Math.min(batchStart + batchSize, maxImages);
      console.log(`[BG Process] Processing batch ${batchStart + 1}-${batchEnd} of ${maxImages} images`);
      
      const batchPromises = [];
      
      for (let i = batchStart; i < batchEnd; i++) {
        const imageUrl = images[i];
        if (!imageUrl) continue;
        
        const uploadPromise = processImage(
          imageUrl,
          productNameForUpload,
          selectedUrl,
          i,
          maxImages,
          slug
        ).then(uploadedUrls => {
          if (uploadedUrls.length > 0) {
            successfulUploads++;
            return uploadedUrls;
          } else {
            failedUploads++;
            return [];
          }
        }).catch(error => {
          failedUploads++;
          console.error(`[BG Process] Image upload failed for index ${i}:`, error);
          return [];
        });
        
        batchPromises.push(uploadPromise);
      }
      
      // Wait for batch to complete
      const batchResults = await Promise.all(batchPromises);
      
      // Process successful uploads
      batchResults.forEach(urls => {
        uploadedImages.push(...urls);
      });
      
      // Small delay between batches to avoid rate limiting
      if (batchEnd < maxImages) {
        await new Promise(resolve => setTimeout(resolve, 1000));
      }
    }

    monitor.endStep(slug, 'image_upload', failedUploads > 0 ? 'success' : 'success');
    console.log(`[BG Process] Uploaded ${successfulUploads} images, ${failedUploads} failed`);

    // Step 4: Translate extracted data using Gemini AI
    monitor.startStep(slug, 'translation');
    console.log(`[BG Process] Step 4: Translating product data...`);
    
    // Graceful degradation for images
    let finalImages = uploadedImages.length > 0 ? uploadedImages : images;
    if (finalImages.length === 0) {
      console.warn(`[BG Process] No images available, keeping original images`);
      finalImages = oldProduct.images;
    }
    if (uploadedImages.length === 0 && images.length > 0) {
      console.warn(`[BG Process] Upload failed but scraped images available, using scraped images`);
      finalImages = images;
    }
    
    let newProduct: TranslatedProduct;
    
    if (extractedData) {
      // Create a product object for translation
      const productForTranslation: TranslateProduct = {
        name: extractedData.name,
        price: oldProduct.price, // Keep original price (in Tugrug)
        amount: extractedData.amount || oldProduct.amount,
        images: finalImages,
        potency: extractedData.potency || "",
        benefits: extractedData.benefits || "",
        how_to_use: extractedData.how_to_use || "",
        dailyIntake: extractedData.servingSize || "",
        description: extractedData.description || "",
        ingredients: extractedData.ingredients || [],
        weightGrams: extractedData.weightGrams || oldProduct.weightGrams,
        url: selectedUrl,
        scrapedAt: new Date().toISOString(),
        imagesScrapedAt: new Date().toISOString(),
        scrapeError: false,
        scrapeErrorMsg: "",
        brand: extractedData.brand || oldProduct.brand,
        slug: slug,
      };
      
      try {
        console.log(`[BG Process] Translating extracted data to Mongolian...`);
        const translatedProduct = await translate(productForTranslation);
        
        newProduct = {
          ...translatedProduct,
          slug: slug, // Preserve the slug
        };
        
        monitor.endStep(slug, 'translation', 'success');
        console.log(`[BG Process] Translation completed for: ${newProduct.name}`);
      } catch (translationError) {
        monitor.endStep(slug, 'translation', 'failed', translationError instanceof Error ? translationError.message : String(translationError));
        console.error(`[BG Process] Translation failed, using extracted data without translation:`, translationError);
        
        // Fall back to extracted data without translation
        newProduct = {
          name: extractedData.name,
          price: oldProduct.price,
          amount: extractedData.amount || oldProduct.amount,
          images: finalImages,
          potency: extractedData.potency || oldProduct.potency,
          benefits: extractedData.benefits || oldProduct.benefits,
          how_to_use: extractedData.how_to_use || oldProduct.how_to_use,
          servingSize: extractedData.servingSize || oldProduct.servingSize,
          description: extractedData.description || oldProduct.description,
          ingredients: extractedData.ingredients || oldProduct.ingredients,
          weightGrams: extractedData.weightGrams || oldProduct.weightGrams,
          url: selectedUrl,
          brand: extractedData.brand || oldProduct.brand,
          slug: slug,
        };
      }
    } else {
      // No extracted data - just update URL and images
      monitor.endStep(slug, 'translation', 'success');
      console.log(`[BG Process] No extracted data available, updating URL and images only`);
      
      newProduct = {
        ...oldProduct,
        url: selectedUrl,
        images: finalImages,
      };
    }

    // Update status with new data
    productReviewStatus[slug] = {
      status: 'pending-review',
      oldData: oldProduct,
      newData: newProduct,
      selectedUrl,
    };
    await saveReviewStatus();

    monitor.endProcess(slug, 'success');
    console.log(`[BG Process] Completed for ${slug}`);
  } catch (error) {
    console.error(`[BG Process] Fatal error for ${slug}:`, error);
    
    monitor.endProcess(slug, 'failed');
    
    // Set status to marked-wrong on fatal error
    productReviewStatus[slug] = {
      status: 'marked-wrong',
      oldData: oldProduct,
    };
    await saveReviewStatus();
  }
}

console.log(`Server running at http://localhost:${PORT}`);

