import { chromium } from "playwright";
import type { Browser, Page, BrowserContext } from "playwright";

export interface CarouselImagesResult {
  productUrl: string;
  images: string[];
}

/**
 * Extracts the base image ID from an Amazon image URL.
 * Example: "61xFaGd5CoL._AC_SY679_.jpg" -> "61xFaGd5CoL"
 * Example: "61xFaGd5CoL.jpg" -> "61xFaGd5CoL"
 */
function extractBaseImageId(url: string): string | null {
  // Pattern: https://m.media-amazon.com/images/I/{IMAGE_ID}.{QUALITY}.jpg
  // Extract the image ID part (everything between /I/ and the quality indicator or extension)
  const match = url.match(/\/images\/I\/([^\/]+)\.(jpg|jpeg|png)/i);
  if (!match) return null;
  
  const fullImageId = match[1];
  if (!fullImageId) return null;
  
  // Remove quality indicators to get base ID
  // Quality indicators: _AC_SY679_, _AC_SL1366_, _AC_US40_, etc.
  // They appear as: IMAGE_ID._AC_QUALITY_ or IMAGE_ID._SL123_
  const baseId = fullImageId
    .replace(/\._AC_[A-Z]+\d+_$/i, "") // Remove _AC_SY679_ type indicators
    .replace(/\._SL\d+_$/i, ""); // Remove _SL123_ type indicators
  
  return baseId;
}

/**
 * Determines the quality score of an image URL.
 * Higher score = higher quality.
 */
function getImageQualityScore(url: string): number {
  let score = 0;
  
  // Base score for having no quality indicators (usually highest quality)
  if (!url.match(/\._AC_[A-Z]+\d+_/i) && !url.match(/\._SL\d+_/i)) {
    score += 10000;
  }
  
  // Extract numeric values from quality indicators
  // _AC_SL1366_ (specific size) is usually highest quality
  const slMatch = url.match(/\._AC_SL(\d+)_/i);
  if (slMatch && slMatch[1]) {
    score += 5000 + parseInt(slMatch[1], 10);
  }
  
  // _AC_SY879_ (size) - higher number = higher quality
  const syMatch = url.match(/\._AC_SY(\d+)_/i);
  if (syMatch && syMatch[1]) {
    score += 3000 + parseInt(syMatch[1], 10);
  }
  
  // _AC_US40_ (thumbnail) - lower quality
  const usMatch = url.match(/\._AC_US(\d+)_/i);
  if (usMatch && usMatch[1]) {
    score += 1000 - parseInt(usMatch[1], 10);
  }
  
  // Prefer URLs with data-old-hires (these are usually highest quality)
  if (url.includes("old-hires") || url.includes("SL")) {
    score += 2000;
  }
  
  // Penalize A+ content images with very small size indicators (SX150, SX200, etc.)
  const sxMatch = url.match(/SX(\d+)/i);
  if (sxMatch && sxMatch[1]) {
    const sxSize = parseInt(sxMatch[1], 10);
    if (sxSize < 500) {
      // Heavily penalize very small images (SX150, SX200, etc.)
      score -= 10000;
    } else if (sxSize < 800) {
      // Penalize small images
      score -= 5000;
    } else {
      // Reward larger images
      score += sxSize;
    }
  }
  
  // Check for small dimensions in A+ content images (e.g., __CR0,0,1000,2000_PT0_SX150)
  const crMatch = url.match(/__CR\d+,\d+,(\d+),(\d+)/i);
  if (crMatch && crMatch[1] && crMatch[2]) {
    const width = parseInt(crMatch[1], 10);
    const height = parseInt(crMatch[2], 10);
    // If dimensions are very small, penalize
    if (width < 1000 || height < 1000) {
      score -= 10000;
    }
  }
  
  return score;
}

/**
 * Deduplicates images by grouping them by base image ID and selecting
 * the highest quality version of each unique image.
 * Also filters out very low quality images that are likely duplicates.
 */
export function deduplicateImages(images: string[]): string[] {
  // First, filter out obviously low-quality images before deduplication
  // NEVER filter out data-old-hires URLs - they're always highest quality
  const filteredImages = images.filter((url) => {
    // NEVER filter out data-old-hires URLs - always include them
    if (url.includes("old-hires")) {
      return true;
    }
    
    // Filter out A+ content images with very small size indicators
    const sxMatch = url.match(/SX(\d+)/i);
    if (sxMatch && sxMatch[1]) {
      const sxSize = parseInt(sxMatch[1], 10);
      if (sxSize < 500) {
        // Remove very small images (SX150, SX200, etc.)
        return false;
      }
    }
    
    // Filter out images with very small dimensions
    const crMatch = url.match(/__CR\d+,\d+,(\d+),(\d+)/i);
    if (crMatch && crMatch[1] && crMatch[2]) {
      const width = parseInt(crMatch[1], 10);
      const height = parseInt(crMatch[2], 10);
      // Remove images with very small dimensions
      if (width < 1000 && height < 1000) {
        return false;
      }
    }
    
    return true;
  });
  
  // Group images by their base ID
  const imageGroups = new Map<string, string[]>();
  
  for (const url of filteredImages) {
    const baseId = extractBaseImageId(url);
    if (!baseId) {
      // If we can't extract a base ID, keep it as-is (might be a unique image)
      const key = `unique_${url}`;
      imageGroups.set(key, [url]);
      continue;
    }
    
    if (!imageGroups.has(baseId)) {
      imageGroups.set(baseId, []);
    }
    imageGroups.get(baseId)!.push(url);
  }
  
  // For each group, select the highest quality image
  const deduplicated: string[] = [];
  
  for (const [baseId, urls] of imageGroups.entries()) {
    if (urls.length === 1 && urls[0]) {
      // Only one version, keep it
      deduplicated.push(urls[0]);
    } else {
      // Multiple versions - select the one with highest quality score
      const sorted = urls.sort((a, b) => {
        const scoreA = getImageQualityScore(a);
        const scoreB = getImageQualityScore(b);
        return scoreB - scoreA; // Sort descending (highest first)
      });
      
      if (sorted[0]) {
        deduplicated.push(sorted[0]);
      }
    }
  }
  
  return deduplicated;
}

/**
 * Extracts all carousel images from an Amazon product page using browser automation.
 * Uses multiple methods to ensure we capture all available product images.
 * @param productUrl - The Amazon product URL to scrape
 * @param browser - Optional browser instance to reuse (creates new one if not provided)
 */
export async function getCarouselImages(
  productUrl: string,
  browser?: Browser,
): Promise<CarouselImagesResult> {
  const shouldCloseBrowser = !browser;
  let browserInstance: Browser;
  
  if (browser) {
    browserInstance = browser;
  } else {
    browserInstance = await chromium.launch({
      headless: true,
    });
  }

  let context: BrowserContext | null = null;
  let page: Page | null = null;

  try {
    console.log(`  [getCarouselImages] Creating new context...`);
    context = await browserInstance.newContext({
      userAgent:
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    });
    
    // Add Amazon session cookies to handle location/shipping issues
    await context.addCookies([
      {
        name: "session-token",
        value: "9oW32mDOLV59LN3zDOYTnf0x/r+UsNzm7e8F24pcmg1hfbxAvWrfZY3wSrN+zNJ0NNMqJHL45lejVAs87NwE5tfmKtmZ0tJqAzvMsZGRM007qAn4f29pkcHYOku1PPClF8NrYV6Kx/tDSxdbjqEc4XZBC4az4rF4bdYpwmNp+NDqA9ay6LNdPaSD/XnOsAM38ByD4cUQcZ0BBhPqBeUWQ1J/0uVHIiBCLKfSFWHeAzKjZzzIdAqyCXTAMQ1iLQ9xzo58/rfCRShAf6M6MNG5R1LoXIqGkoe8meqfwBiy1xG4f3TfSlMCrwcKVuwYSqW+S96KzEej6cMyWp+TubCOKRKwm5FPIc4p",
        domain: ".amazon.com",
        path: "/",
      },
      {
        name: "session-id",
        value: "141-9555814-9016636",
        domain: ".amazon.com",
        path: "/",
      },
      {
        name: "session-id-time",
        value: "2082787201l",
        domain: ".amazon.com",
        path: "/",
      },
    ]);
    console.log(`  [getCarouselImages] Added Amazon session cookies`);
    
    console.log(`  [getCarouselImages] Creating new page...`);
    page = await context.newPage();

    console.log(`  [getCarouselImages] Navigating to: ${productUrl}`);
    // Use "load" instead of "networkidle" - Amazon pages have continuous network activity
    // "load" waits for the load event which is more reliable
    await page.goto(productUrl, { 
      waitUntil: "load",
      timeout: 30000 // 30 second timeout (reduced from 60)
    });
    console.log(`  [getCarouselImages] Navigation complete`);

    // Wait for images to load - increased from 3000ms to 5000ms
    console.log(`  [getCarouselImages] Waiting for images to load...`);
    await page.waitForTimeout(5000);

    // Wait for landing image to exist and have data-old-hires attribute
    console.log(`  [getCarouselImages] Waiting for landing image...`);
    try {
      await page.waitForSelector("#landingImage", { timeout: 30000 });
      await page.waitForFunction(
        () => {
          const landing = (globalThis as any).document.querySelector("#landingImage");
          return landing?.getAttribute("data-old-hires") !== null;
        },
{ timeout: 30000 }
      );
      console.log(`  [getCarouselImages] Landing image ready with data-old-hires`);
    } catch (error) {
      console.log(`  [getCarouselImages] Landing image wait timeout, continuing...`);
    }

    // Wait for altImages container to be visible
    console.log(`  [getCarouselImages] Waiting for altImages container...`);
    try {
      await page.waitForSelector("#altImages", { timeout: 30000 });
      console.log(`  [getCarouselImages] altImages container found`);
    } catch (error) {
      console.log(`  [getCarouselImages] altImages container not found, continuing...`);
    }

    // Scroll to image block to trigger lazy-loaded images
    console.log(`  [getCarouselImages] Looking for image block...`);
    const imageBlock = await page.locator("#imageBlock, #altImages").first();
    if (await imageBlock.isVisible()) {
      console.log(`  [getCarouselImages] Scrolling to image block...`);
      await imageBlock.scrollIntoViewIfNeeded();
      await page.waitForTimeout(3000); // Increased from 2000ms to 3000ms
    } else {
      console.log(`  [getCarouselImages] Image block not visible, continuing...`);
    }

    // Extract landing image data FIRST (most reliable source)
    console.log(`  [getCarouselImages] Extracting landing image data FIRST...`);
    const highQualityImages = new Set<string>();
    
    // Get initial landing image high-quality URL with retry logic
    let landingImageExtracted = false;
    for (let retry = 0; retry < 3; retry++) {
      const initialLandingImage = await page.evaluate(() => {
        const landing = (globalThis as any).document.querySelector("#landingImage");
        return {
          dataOldHires: landing?.getAttribute("data-old-hires"),
          dataADynamic: landing?.getAttribute("data-a-dynamic-image"),
        };
      });
      
      if (initialLandingImage.dataOldHires) {
        highQualityImages.add(initialLandingImage.dataOldHires);
        console.log(`  [getCarouselImages] Found landing image data-old-hires: ${initialLandingImage.dataOldHires}`);
        landingImageExtracted = true;
      }
      if (initialLandingImage.dataADynamic) {
        try {
          const parsed = JSON.parse(initialLandingImage.dataADynamic);
          const urls = Object.keys(parsed);
          urls.forEach((url: string) => {
            highQualityImages.add(url);
          });
          console.log(`  [getCarouselImages] Found landing image data-a-dynamic-image with ${urls.length} URLs`);
          landingImageExtracted = true;
        } catch (e) {
          // Ignore parse errors
        }
      }
      
      if (landingImageExtracted) {
        break;
      }
      
      if (retry < 2) {
        console.log(`  [getCarouselImages] Landing image data not found, retrying in 2s... (attempt ${retry + 1}/3)`);
        await page.waitForTimeout(2000);
      }
    }
    
    if (!landingImageExtracted) {
      console.log(`  [getCarouselImages] Warning: Could not extract landing image data after 3 attempts`);
    }
    
    console.log(`  [getCarouselImages] After landing image: ${highQualityImages.size} images`);

    // Method: Click on each thumbnail to load high-quality images
    // Use page.evaluate() for more reliable thumbnail detection
    console.log(`  [getCarouselImages] Finding thumbnail buttons...`);
    
    // Try using locator first
    let thumbnailButtons = await page.locator(
      "#altImages li.imageThumbnail button, #altImages li.imageThumbnail input[type='radio'], #altImages li.imageThumbnail .a-button"
    ).all();
    
    // If locator finds 0, use JavaScript evaluation as fallback
    if (thumbnailButtons.length === 0) {
      console.log(`  [getCarouselImages] Locator found 0 thumbnails, using JavaScript evaluation...`);
      const thumbnailCount = await page.evaluate(() => {
        return (globalThis as any).document.querySelectorAll('#altImages li.imageThumbnail .a-button').length;
      });
      console.log(`  [getCarouselImages] Found ${thumbnailCount} thumbnails via JavaScript evaluation`);
      
      // Wait for at least one thumbnail to be available
      try {
        await page.waitForSelector('#altImages li.imageThumbnail', { timeout: 5000 });
        // Get thumbnails using evaluate and click them directly
        const thumbnailIndices = await page.evaluate(() => {
          const buttons = Array.from((globalThis as any).document.querySelectorAll('#altImages li.imageThumbnail .a-button'));
          return buttons.map((_, idx) => idx);
        });
        
        // Click thumbnails using evaluate
        for (let i = 0; i < thumbnailIndices.length; i++) {
          try {
            await page.evaluate((index) => {
              const buttons = Array.from((globalThis as any).document.querySelectorAll('#altImages li.imageThumbnail .a-button'));
              if (buttons[index]) {
                (buttons[index] as any).click();
              }
            }, i);
            
            await page.waitForTimeout(1500);
            
            // Extract high-quality URL from the updated landing image
            const landingImageData = await page.evaluate(() => {
              const landing = (globalThis as any).document.querySelector("#landingImage");
              return {
                dataOldHires: landing?.getAttribute("data-old-hires"),
                dataADynamic: landing?.getAttribute("data-a-dynamic-image"),
                src: landing?.getAttribute("src"),
              };
            });
            
            if (landingImageData.dataOldHires) {
              highQualityImages.add(landingImageData.dataOldHires);
            }
            if (landingImageData.dataADynamic) {
              try {
                const parsed = JSON.parse(landingImageData.dataADynamic);
                Object.keys(parsed).forEach((url: string) => {
                  highQualityImages.add(url);
                });
              } catch (e) {
                // Ignore parse errors
              }
            }
            if (landingImageData.src) {
              const src = landingImageData.src;
              const hasHighQuality = 
                src.match(/\._AC_SL\d+_/i) || 
                (src.match(/\._AC_SY\d+_/i) && parseInt(src.match(/\._AC_SY(\d+)_/i)?.[1] || "0") >= 600) || 
                src.match(/\._AC_/i);
              
              if (hasHighQuality && !src.match(/\._AC_US\d+_/i)) {
                highQualityImages.add(src);
              }
            }
          } catch (error) {
            console.warn(`  [getCarouselImages] Failed to click thumbnail ${i + 1}:`, error);
          }
        }
        
        console.log(`  [getCarouselImages] Clicked through ${thumbnailIndices.length} thumbnails via JavaScript`);
        console.log(`  [getCarouselImages] After thumbnails: ${highQualityImages.size} images`);
      } catch (error) {
        console.log(`  [getCarouselImages] Could not find thumbnails, continuing without clicking...`);
      }
    } else {
      console.log(`  [getCarouselImages] Found ${thumbnailButtons.length} thumbnail buttons via locator`);
      
      // Click on each thumbnail and extract high-quality image
      console.log(`  [getCarouselImages] Clicking through ${thumbnailButtons.length} thumbnails...`);
      for (let i = 0; i < thumbnailButtons.length; i++) {
        try {
          const thumbnailButton = thumbnailButtons[i];
          if (!thumbnailButton) continue;
          
          // Click the thumbnail
          console.log(`  [getCarouselImages] Clicking thumbnail ${i + 1}/${thumbnailButtons.length}...`);
          await thumbnailButton.click();
          
          // Wait for the landing image to update
          await page.waitForTimeout(1500);
          
          // Extract high-quality URL from the updated landing image
          const landingImageData = await page.evaluate(() => {
            const landing = (globalThis as any).document.querySelector("#landingImage");
            return {
              dataOldHires: landing?.getAttribute("data-old-hires"),
              dataADynamic: landing?.getAttribute("data-a-dynamic-image"),
              src: landing?.getAttribute("src"),
            };
          });
          
          if (landingImageData.dataOldHires) {
            highQualityImages.add(landingImageData.dataOldHires);
          }
          if (landingImageData.dataADynamic) {
            try {
              const parsed = JSON.parse(landingImageData.dataADynamic);
              Object.keys(parsed).forEach((url: string) => {
                highQualityImages.add(url);
              });
            } catch (e) {
              // Ignore parse errors
            }
          }
          // Only add the src if it has high-quality indicators
          // Skip thumbnails (_AC_US) and URLs without quality indicators
          if (landingImageData.src) {
            const src = landingImageData.src;
            const hasHighQuality = 
              src.match(/\._AC_SL\d+_/i) || // SL quality (usually 1200+)
              (src.match(/\._AC_SY\d+_/i) && parseInt(src.match(/\._AC_SY(\d+)_/i)?.[1] || "0") >= 600) || // SY quality 600+
              src.match(/\._AC_/i); // Any other AC quality indicator (but not US)
            
            // Don't add if it's a thumbnail or has no quality indicator
            if (hasHighQuality && !src.match(/\._AC_US\d+_/i)) {
              highQualityImages.add(src);
            }
          }
        } catch (error) {
          console.warn(`  [getCarouselImages] Failed to click thumbnail ${i + 1}:`, error);
          // Continue with next thumbnail
        }
      }
      
      console.log(`  [getCarouselImages] After thumbnails: ${highQualityImages.size} images`);
    }

    // Scroll to product description section to trigger lazy-loaded images
    console.log(`  [getCarouselImages] Looking for description section...`);
    const descriptionSection = await page.locator("#aplus_feature_div, #productDescription_feature_div").first();
    if (await descriptionSection.isVisible()) {
      console.log(`  [getCarouselImages] Scrolling to description section...`);
      await descriptionSection.scrollIntoViewIfNeeded();
      await page.waitForTimeout(2000);
    } else {
      console.log(`  [getCarouselImages] Description section not visible, continuing...`);
    }

    // Also extract images using JavaScript evaluation as a fallback
    console.log(`  [getCarouselImages] Extracting images via JavaScript evaluation...`);
    // Note: Code inside evaluate() runs in browser context where document is available
    const images = await page.evaluate(() => {
      // Type assertion for browser context - code runs in browser where DOM APIs exist
      const doc = (globalThis as any).document;
      const imageSet = new Set<string>();

      // Method 1: Extract from landing image's data-a-dynamic-image attribute
      // This contains all available image sizes for the main product image
      // Extract ALL URLs - don't filter them
      const landingImg = doc.querySelector("#landingImage") as any;
      if (landingImg) {
        const dynamicData = landingImg.getAttribute("data-a-dynamic-image");
        if (dynamicData) {
          try {
            const parsed = JSON.parse(dynamicData);
            // Extract ALL URLs from data-a-dynamic-image (don't filter)
            Object.keys(parsed).forEach((url) => {
              imageSet.add(url);
            });
          } catch (e) {
            console.warn("Failed to parse data-a-dynamic-image:", e);
          }
        }

        // Also get data-old-hires if available (highest resolution)
        // NEVER filter out data-old-hires URLs - they're always highest quality
        const oldHires = landingImg.getAttribute("data-old-hires");
        if (oldHires) {
          imageSet.add(oldHires);
        }
      }

      // Method 2: Skip thumbnails - we're already clicking them to get high-quality images
      // Only extract from thumbnails if they have data-old-hires (which is rare)
      // We skip thumbnail conversion since clicking them gives us the actual high-quality URLs

      // Method 3: Extract from all images in imageBlock
      const imageBlockImgs = doc.querySelectorAll(
        "#imageBlock img, #imageBlock_feature_div img"
      ) as any;
      Array.from(imageBlockImgs).forEach((img: any) => {
        const dataOldHires = img.getAttribute("data-old-hires");
        const dataADynamic = img.getAttribute("data-a-dynamic-image");

        if (dataOldHires) {
          imageSet.add(dataOldHires);
        }

        if (dataADynamic) {
          try {
            const parsed = JSON.parse(dataADynamic);
            Object.keys(parsed).forEach((url) => imageSet.add(url));
          } catch (e) {
            // Not JSON, ignore
          }
        }

        // Only add src if it's a high-quality URL (has quality indicators like _AC_SL, _AC_SY with high numbers)
        // Skip thumbnail URLs (_AC_US40_ and similar) and URLs without quality indicators
        const src = img.getAttribute("src");
        if (src && !src.includes("pixel") && !src.includes("icon")) {
          // Only add if it has high-quality indicators
          // _AC_SL (usually 1200+) or _AC_SY (usually 600+) are high quality
          // Skip _AC_US (thumbnails) and URLs without quality indicators
          const hasHighQuality = 
            src.match(/\._AC_SL\d+_/i) || // SL quality (usually 1200+)
            src.match(/\._AC_SY\d+_/i) && parseInt(src.match(/\._AC_SY(\d+)_/i)?.[1] || "0") >= 600; // SY quality 600+
          
          if (hasHighQuality) {
            imageSet.add(src);
          }
        }
      });

      // Method 4: Extract images from product description sections
      // These include A+ content and product description images
      const descriptionSections = doc.querySelectorAll(
        "#aplus_feature_div, #productDescription_feature_div"
      ) as any;
      
      Array.from(descriptionSections).forEach((section: any) => {
        const sectionImgs = section.querySelectorAll("img") as any;
        Array.from(sectionImgs).forEach((img: any) => {
          // Get data-src first (lazy-loaded images)
          const dataSrc = img.getAttribute("data-src");
          if (dataSrc && dataSrc.trim()) {
            // Filter out placeholder images and small/low-quality images
            if (
              !dataSrc.includes("grey-pixel") &&
              !dataSrc.includes("pixel") &&
              !dataSrc.includes("icon") &&
              (dataSrc.includes(".jpg") || dataSrc.includes(".jpeg") || dataSrc.includes(".png"))
            ) {
              // Filter out A+ content images with very small size indicators (SX150, SX200, etc.)
              const sxMatch = dataSrc.match(/SX(\d+)/i);
              if (sxMatch && sxMatch[1]) {
                const sxSize = parseInt(sxMatch[1], 10);
                if (sxSize < 500) {
                  // Skip very small images
                  return;
                }
              }
              
              // Filter out images with very small dimensions
              const crMatch = dataSrc.match(/__CR\d+,\d+,(\d+),(\d+)/i);
              if (crMatch && crMatch[1] && crMatch[2]) {
                const width = parseInt(crMatch[1], 10);
                const height = parseInt(crMatch[2], 10);
                if (width < 1000 && height < 1000) {
                  // Skip images with very small dimensions
                  return;
                }
              }
              
              imageSet.add(dataSrc);
            }
          }

          // Get src attribute (may be placeholder or actual image)
          const src = img.getAttribute("src");
          if (src && src.trim()) {
            // Filter out placeholder images and low-quality thumbnails
            if (
              !src.includes("grey-pixel") &&
              !src.includes("pixel") &&
              !src.includes("icon") &&
              (src.includes(".jpg") || src.includes(".jpeg") || src.includes(".png"))
            ) {
              // For description images, we accept various formats:
              // - A+ content images: https://m.media-amazon.com/images/S/aplus-media-library-service-media/...
              // - Regular product images: https://m.media-amazon.com/images/I/...
              // Filter out small thumbnails (_AC_SR150,300___) but accept larger ones
              const isSmallThumbnail = src.match(/\._AC_SR\d+,\d+___/i);
              if (isSmallThumbnail && parseInt(src.match(/\._AC_SR(\d+),/i)?.[1] || "0") < 300) {
                return; // Skip small thumbnails
              }
              
              // Filter out A+ content images with very small size indicators (SX150, SX200, etc.)
              const sxMatch = src.match(/SX(\d+)/i);
              if (sxMatch && sxMatch[1]) {
                const sxSize = parseInt(sxMatch[1], 10);
                if (sxSize < 500) {
                  // Skip very small images
                  return;
                }
              }
              
              // Filter out images with very small dimensions
              const crMatch = src.match(/__CR\d+,\d+,(\d+),(\d+)/i);
              if (crMatch && crMatch[1] && crMatch[2]) {
                const width = parseInt(crMatch[1], 10);
                const height = parseInt(crMatch[2], 10);
                if (width < 1000 && height < 1000) {
                  // Skip images with very small dimensions
                  return;
                }
              }
              
              imageSet.add(src);
            }
          }

          // Also check for data-old-hires and data-a-dynamic-image
          const dataOldHires = img.getAttribute("data-old-hires");
          if (dataOldHires) {
            imageSet.add(dataOldHires);
          }

          const dataADynamic = img.getAttribute("data-a-dynamic-image");
          if (dataADynamic) {
            try {
              const parsed = JSON.parse(dataADynamic);
              Object.keys(parsed).forEach((url) => imageSet.add(url));
            } catch (e) {
              // Not JSON, ignore
            }
          }
        });
      });

      // Filter out icons, pixels, thumbnails, and non-image URLs
      // NEVER filter out data-old-hires URLs - they're always highest quality
      const filteredImages = Array.from(imageSet).filter((url) => {
        if (!url) return false;
        
        // NEVER filter out data-old-hires URLs - always include them
        if (url.includes("old-hires")) {
          return true;
        }
        
        // Must be an image file
        if (!url.includes(".jpg") && !url.includes(".jpeg") && !url.includes(".png")) {
          return false;
        }
        
        // Filter out icons, pixels, and other non-product images
        if (
          url.includes("icon") ||
          url.includes("pixel") ||
          url.includes("sash") ||
          url.includes("svg")
        ) {
          return false;
        }
        
        // Filter out A+ content images with very small size indicators (SX150, SX200, etc.)
        const sxMatch = url.match(/SX(\d+)/i);
        if (sxMatch && sxMatch[1]) {
          const sxSize = parseInt(sxMatch[1], 10);
          if (sxSize < 500) {
            // Remove very small images
            return false;
          }
        }
        
        // Filter out images with very small dimensions
        const crMatch = url.match(/__CR\d+,\d+,(\d+),(\d+)/i);
        if (crMatch && crMatch[1] && crMatch[2]) {
          const width = parseInt(crMatch[1], 10);
          const height = parseInt(crMatch[2], 10);
          if (width < 1000 && height < 1000) {
            // Remove images with very small dimensions
            return false;
          }
        }
        
        // Filter out thumbnail URLs (low quality indicators) - but allow A+ content images
        // A+ content images don't always have quality indicators, so we check differently
        const isAPlusImage = url.includes("aplus-media-library-service-media");
        if (!isAPlusImage && url.match(/\._AC_US\d+_/i)) {
          return false; // US quality is for thumbnails
        }
        
        // For regular product images, be less aggressive with filtering
        // If it has any quality indicator, include it
        if (!isAPlusImage) {
          const hasQualityIndicator = 
            url.match(/\._AC_SL\d+_/i) || 
            url.match(/\._AC_SY\d+_/i) ||
            url.match(/\._AC_/i); // Any AC quality indicator
          
          // If no quality indicator, it might be a converted thumbnail - skip it
          if (!hasQualityIndicator) {
            return false;
          }
        }
        
        return true;
      });

      return filteredImages;
    });

    // Combine high-quality images from clicking thumbnails with fallback extraction
    console.log(`  [getCarouselImages] Combining images...`);
    const allImages = Array.from(highQualityImages);
    images.forEach((img) => {
      allImages.push(img);
    });
    console.log(`  [getCarouselImages] After JS eval: ${images.length} images`);
    console.log(`  [getCarouselImages] Found ${allImages.length} total images before deduplication`);

    // Close context and page, but not browser if it was passed in
    console.log(`  [getCarouselImages] Closing page and context...`);
    if (page) {
      await page.close().catch(() => {});
    }
    if (context) {
      await context.close().catch(() => {});
    }

    // Only close browser if we created it
    if (shouldCloseBrowser) {
      console.log(`  [getCarouselImages] Closing browser...`);
      await browserInstance.close();
    }

    // Deduplicate images and get highest quality versions
    console.log(`  [getCarouselImages] Deduplicating images...`);
    const deduplicatedImages = deduplicateImages(allImages);
    console.log(`  [getCarouselImages] Before dedup: ${allImages.length}, After dedup: ${deduplicatedImages.length} unique images`);

    // If no images found after deduplication, throw error
    if (deduplicatedImages.length === 0) {
      throw new Error("no images found");
    }

    return {
      productUrl,
      images: deduplicatedImages,
    };
  } catch (error) {
    // Clean up on error
    try {
      if (page && !page.isClosed()) {
        await page.close().catch(() => {});
      }
      if (context) {
        await context.close().catch(() => {});
      }
      if (shouldCloseBrowser && browserInstance) {
        await browserInstance.close().catch(() => {});
      }
    } catch (cleanupError) {
      // Ignore cleanup errors
    }
    
    // Check if error is due to closed browser/context
    const errorMessage = error instanceof Error ? error.message : String(error);
    if (errorMessage.includes("closed") || errorMessage.includes("Target page")) {
      console.error(`  [getCarouselImages] Browser/context was closed: ${errorMessage}`);
      throw new Error("Browser or context was closed during navigation");
    }
    
    console.error(`  [getCarouselImages] Error fetching carousel images from ${productUrl}:`, errorMessage);
    throw error;
  }
}

/**
 * Loads a product URL from the product-urls.json file
 */
async function loadProductUrl(): Promise<string | undefined> {
  try {
    const products = (await Bun.file("./product-urls.json").json()) as Array<{
      url?: string;
    }>;

    return products.find((product) => typeof product?.url === "string")?.url;
  } catch (error) {
    console.warn("Could not load product URL:", error);
    return undefined;
  }
}

// Main function for testing
async function main() {
  const url = await loadProductUrl();

  if (!url) {
    console.error("No product URL found in product-urls.json.");
    process.exit(1);
  }

  console.log("Extracting carousel images from:", url);

  try {
    const result = await getCarouselImages(url);
    console.log(`\nFound ${result.images.length} unique images (after deduplication):`);
    result.images.forEach((img, index) => {
      console.log(`${index + 1}. ${img}`);
    });

    // Save to file
    await Bun.write("carousel-images.json", JSON.stringify(result, null, 2));
    console.log("\nResults saved to carousel-images.json");
  } catch (error) {
    console.error("Failed to extract carousel images:", error);
    process.exit(1);
  }
}

if (import.meta.main) {
  main();
}
