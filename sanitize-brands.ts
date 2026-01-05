const sanitizeBrands = async () => {
  // Read products-final.json
  const products = await Bun.file("products-final.json").json();

  // Count brand occurrences to find the most common capitalization
  const brandCounts = new Map<string, Map<string, number>>();

  for (const product of products) {
    if (!product.brand) continue;

    const brand = product.brand;
    const normalized = brand.toLowerCase().trim();

    if (!brandCounts.has(normalized)) {
      brandCounts.set(normalized, new Map());
    }

    const variants = brandCounts.get(normalized)!;
    variants.set(brand, (variants.get(brand) || 0) + 1);
  }

  // Find the most common capitalization for each brand
  const brandNormalization = new Map<string, string>();

  for (const [normalized, variants] of brandCounts.entries()) {
    let mostCommon = normalized;
    let maxCount = 0;

    for (const [variant, count] of variants.entries()) {
      if (count > maxCount) {
        maxCount = count;
        mostCommon = variant;
      }
    }

    // If the most common variant is all lowercase, capitalize it properly
    if (mostCommon === mostCommon.toLowerCase() && normalized.length > 0) {
      // Capitalize first letter of each word
      mostCommon = normalized
        .split(/\s+/)
        .map(word => {
          // Handle special cases like "NOW", "DHA", etc. - check if it should be all caps
          const upperWord = word.toUpperCase();
          if (word.length <= 3 && (upperWord === "NOW" || upperWord === "DHA" || upperWord === "EPA" || upperWord === "MSM" || upperWord === "NAC" || upperWord === "B12" || upperWord === "D3" || upperWord === "K2")) {
            return upperWord;
          }
          // Handle apostrophes and special characters
          return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
        })
        .join(" ");
    }

    brandNormalization.set(normalized, mostCommon);
  }

  // Normalize all brands in products
  let normalizedCount = 0;
  for (const product of products) {
    if (!product.brand) continue;

    const normalized = product.brand.toLowerCase().trim();
    const correctBrand = brandNormalization.get(normalized);

    if (correctBrand && product.brand !== correctBrand) {
      product.brand = correctBrand;
      normalizedCount++;
    }
  }

  // Get unique brands with correct capitalization
  const uniqueBrands = Array.from(
    new Set(products.map(p => p.brand).filter(Boolean))
  ).sort();

  // Write updated products back
  await Bun.write("products-final.json", JSON.stringify(products, null, 2));

  // Write sanitized brands.json
  await Bun.write("brands.json", JSON.stringify(uniqueBrands, null, 2));

  console.log(`\nBrand sanitization complete:`);
  console.log(`- Normalized ${normalizedCount} brand entries`);
  console.log(`- Unique brands: ${uniqueBrands.length}`);
  console.log(`- Brands saved to brands.json`);
};

await sanitizeBrands();

