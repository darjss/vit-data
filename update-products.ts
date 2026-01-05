interface ProductUrl {
  name: string;
  price: number;
  brand: string;
  url: string;
}

interface ProductFinal {
  name: string;
  price: number;
  amount: string;
  images: string[];
  potency: string;
  benefits?: string;
  how_to_use?: string;
  dailyIntake: string;
  description: string;
  ingredients: string[];
  weightGrams: number;
  url: string;
  scrapedAt?: string;
  imagesScrapedAt?: string;
  scrapeError?: boolean;
  brand: string;
  slug?: string;
}

function generateSlug(name: string): string {
  return name
    .toLowerCase()
    .trim()
    // Replace special characters and spaces with hyphens
    .replace(/[^\w\s-]/g, "")
    .replace(/[\s_]+/g, "-")
    // Remove multiple consecutive hyphens
    .replace(/-+/g, "-")
    // Remove leading/trailing hyphens
    .replace(/^-+|-+$/g, "");
}

function normalizeUrl(url: string): string {
  // Remove query parameters and fragments, normalize trailing slashes
  try {
    const urlObj = new URL(url);
    return `${urlObj.origin}${urlObj.pathname}`.replace(/\/$/, "");
  } catch {
    return url.split("?")[0].split("#")[0].replace(/\/$/, "");
  }
}

async function main() {
  console.log("Reading product-urls.json...");
  const productUrlsData = await Bun.file("product-urls.json").text();
  const productUrls: ProductUrl[] = JSON.parse(productUrlsData);

  console.log("Reading product-final-final.json...");
  const productsFinalData = await Bun.file("product-final-final.json").text();
  const productsFinal: ProductFinal[] = JSON.parse(productsFinalData);

  // Create a map of URL -> price for quick lookup
  const urlPriceMap = new Map<string, number>();
  for (const productUrl of productUrls) {
    const normalizedUrl = normalizeUrl(productUrl.url);
    // If multiple products have the same URL, keep the highest price
    const existingPrice = urlPriceMap.get(normalizedUrl);
    if (!existingPrice || productUrl.price > existingPrice) {
      urlPriceMap.set(normalizedUrl, productUrl.price);
    }
  }

  console.log(`Created price map with ${urlPriceMap.size} unique URLs`);

  let priceUpdated = 0;
  let slugAdded = 0;
  let priceNotFound = 0;

  // Update prices and generate slugs
  for (const product of productsFinal) {
    // Update price
    const normalizedUrl = normalizeUrl(product.url);
    const newPrice = urlPriceMap.get(normalizedUrl);
    
    if (newPrice !== undefined) {
      if (product.price !== newPrice) {
        product.price = newPrice;
        priceUpdated++;
      }
    } else {
      priceNotFound++;
      console.warn(`Price not found for URL: ${product.url}`);
    }

    // Generate and add slug if not present
    if (!product.slug) {
      product.slug = generateSlug(product.name);
      slugAdded++;
    }
  }

  console.log(`\nUpdates:`);
  console.log(`- Prices updated: ${priceUpdated}`);
  console.log(`- Slugs added: ${slugAdded}`);
  console.log(`- Prices not found: ${priceNotFound}`);

  // Write updated products back to file
  console.log("\nWriting updated products to product-final-final.json...");
  await Bun.write(
    "product-final-final.json",
    JSON.stringify(productsFinal, null, 2)
  );

  console.log("Done!");
}

main();

