// Capitalize brand name properly
function capitalizeBrand(brand: string): string {
  if (!brand || brand.length === 0) return brand;
  
  // If already has proper capitalization (not all lowercase), return as is
  if (brand !== brand.toLowerCase()) {
    return brand;
  }
  
  // Capitalize first letter of each word
  return brand
    .split(/\s+/)
    .map(word => {
      // Handle special cases like "NOW", "DHA", etc.
      const upperWord = word.toUpperCase();
      if (word.length <= 3 && (upperWord === "NOW" || upperWord === "DHA" || upperWord === "EPA" || upperWord === "MSM" || upperWord === "NAC" || upperWord === "B12" || upperWord === "D3" || upperWord === "K2")) {
        return upperWord;
      }
      // Handle apostrophes and special characters
      return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    })
    .join(" ");
}

const addBrands = async () => {
  // Read both JSON files
  const productUrls = await Bun.file("product-urls.json").json();
  const productsFinal = await Bun.file("products-final.json").json();

  // Create a map for quick lookup by URL (primary) and name (fallback)
  const urlToBrand = new Map<string, string>();
  const nameToBrand = new Map<string, string>();

  // Build lookup maps from product-urls.json
  for (const product of productUrls) {
    if (product.url) {
      urlToBrand.set(product.url, product.brand);
    }
    if (product.name) {
      // Normalize name for matching (lowercase, trim)
      const normalizedName = product.name.toLowerCase().trim();
      nameToBrand.set(normalizedName, product.brand);
    }
  }

  let matchedByUrl = 0;
  let matchedByName = 0;
  let unmatched = 0;

  // Add brand to products-final.json
  for (const product of productsFinal) {
    if (product.brand) {
      // Already has brand, skip
      continue;
    }

    let brand: string | undefined;

    // Try to match by URL first (more reliable)
    if (product.url) {
      brand = urlToBrand.get(product.url);
      if (brand) {
        matchedByUrl++;
      }
    }

    // If no URL match, try to match by name
    if (!brand && product.name) {
      const normalizedName = product.name.toLowerCase().trim();
      brand = nameToBrand.get(normalizedName);
      if (brand) {
        matchedByName++;
      }
    }

    // Add brand if found (capitalize if needed)
    if (brand) {
      product.brand = capitalizeBrand(brand);
    } else {
      unmatched++;
      console.warn(`No brand found for: ${product.name || product.url}`);
    }
  }

  // Write updated products back to file
  await Bun.write("products-final.json", JSON.stringify(productsFinal, null, 2));

  console.log(`\nBrand matching complete:`);
  console.log(`- Matched by URL: ${matchedByUrl}`);
  console.log(`- Matched by name: ${matchedByName}`);
  console.log(`- Unmatched: ${unmatched}`);
  console.log(`- Total products: ${productsFinal.length}`);
};

await addBrands();

