import { firecrawl } from "./firecrawl";

// Helper function to check if a URL is a placeholder/no-image
const isPlaceholderImage = (url: string): boolean => {
    const lowerUrl = url.toLowerCase();
    const placeholderPatterns = [
        'no-image',
        'placeholder',
        'default',
        'noimage',
        'missing',
        'not-found',
        '404',
        'blank',
        'empty',
        'none',
        'null',
        'spacer',
        'transparent',
        '1x1',
        'pixel',
    ];
    return placeholderPatterns.some(pattern => lowerUrl.includes(pattern));
};

const getBrands = async () => {
    const products = await Bun.file("products-final.json").json() as Array<{ brand: string }>;
    const brands = products.map((product: { brand: string }) => product.brand);
console.log(brands);

    const brandsSet = new Set(brands);
    console.log(brandsSet);
    Bun.write("brands.json", JSON.stringify(Array.from(brandsSet), null, 2));
    return Array.from(brandsSet);
}

const getBrandLogos = async () => {
    const brands = await Bun.file("brands.json").json() as string[];
    const delayMs = 13000; // 13 seconds between requests to respect rate limits
    const outputFile = "./brand-logos.json";

    // Load existing brand logos if file exists
    let existingBrandLogos: Array<{ brand: string; logo: string | null }> = [];
    try {
        const existingFile = Bun.file(outputFile);
        if (await existingFile.exists()) {
            existingBrandLogos = await existingFile.json() as Array<{ brand: string; logo: string | null }>;
            console.log(`📂 Loaded ${existingBrandLogos.length} existing brand logos\n`);
        }
    } catch (error) {
        console.log(`📂 No existing brand logos file found, starting fresh\n`);
    }

    // Create a map of existing logos for quick lookup
    const existingLogosMap = new Map<string, string | null>();
    for (const item of existingBrandLogos) {
        existingLogosMap.set(item.brand, item.logo);
    }

    // Filter brands that need processing (null logo or placeholder logo)
    const brandsToProcess = brands.filter(brand => {
        if (!brand) return false;
        const existingLogo = existingLogosMap.get(brand);
        // Retry if no logo or if logo is a placeholder
        if (!existingLogo) return true;
        if (typeof existingLogo === "string") {
            return isPlaceholderImage(existingLogo);
        }
        return false;
    });

    const totalBrands = brands.length;
    const brandsToRetry = brandsToProcess.length;
    const alreadyHaveLogos = totalBrands - brandsToRetry;

    console.log(`Starting to find logos for ${totalBrands} brands...`);
    console.log(`   ✅ Already have logos: ${alreadyHaveLogos}`);
    console.log(`   🔄 Need to process/retry: ${brandsToRetry}\n`);

    // Start with existing logos
    const brandLogos: Array<{ brand: string; logo: string | null }> = [...existingBrandLogos];

    for (let i = 0; i < brandsToProcess.length; i++) {
        const brand = brandsToProcess[i];
        if (!brand) continue;

        console.log(`[${i + 1}/${brandsToRetry}] Processing: ${brand}`);

        let logoUrl: string | null = null;

        try {
            // Step 1: Search for brand official website
            const searchQuery = `${brand} vitamin and supplements official website`;
            console.log(`  Searching: "${searchQuery}"`);
            
            const searchResult = await firecrawl.search(searchQuery, {
                limit: 3,
            });

            // Get the first web result URL
            const firstWebResult = searchResult?.web?.[0];
            const brandUrl = firstWebResult && "url" in firstWebResult ? firstWebResult.url : null;

            if (!brandUrl) {
                console.log(`  ⚠️  No website found for ${brand}`);
                brandLogos.push({ brand, logo: null });
                continue;
            }

            console.log(`  Found website: ${brandUrl}`);

            // Step 2: Extract logo using Firecrawl scrape endpoint with branding format
            console.log(`  Extracting brand identity...`);
            
            const scrapeResult = await firecrawl.scrape(brandUrl, {
                formats: ['branding']
            });

            // Extract logo URL from branding data
            if (scrapeResult?.branding && typeof scrapeResult.branding === "object") {
                const branding = scrapeResult.branding as any;

                // Check images object for logo
                if (branding.images && typeof branding.images === "object") {
                    const images = branding.images;

                    // Priority 1: ogImage (usually a proper URL, not a data URI)
                    if (images.ogImage && typeof images.ogImage === "string" && !images.ogImage.startsWith("data:") && !isPlaceholderImage(images.ogImage)) {
                        try {
                            logoUrl = new URL(images.ogImage, brandUrl).href;
                            console.log(`  ✅ Found logo (ogImage): ${logoUrl}`);
                        } catch {
                            if (images.ogImage.startsWith("http://") || images.ogImage.startsWith("https://")) {
                                logoUrl = images.ogImage;
                                console.log(`  ✅ Found logo (ogImage): ${logoUrl}`);
                            }
                        }
                    }

                    // Priority 2: logo (skip if it's a data URI or placeholder)
                    if (!logoUrl && images.logo && typeof images.logo === "string" && !images.logo.startsWith("data:") && !isPlaceholderImage(images.logo)) {
                        try {
                            logoUrl = new URL(images.logo, brandUrl).href;
                            console.log(`  ✅ Found logo (logo): ${logoUrl}`);
                        } catch {
                            if (images.logo.startsWith("http://") || images.logo.startsWith("https://")) {
                                logoUrl = images.logo;
                                console.log(`  ✅ Found logo (logo): ${logoUrl}`);
                            }
                        }
                    }

                    // Priority 3: favicon (fallback, but skip placeholders)
                    if (!logoUrl && images.favicon && typeof images.favicon === "string" && !isPlaceholderImage(images.favicon)) {
                        try {
                            logoUrl = new URL(images.favicon, brandUrl).href;
                            console.log(`  ✅ Found logo (favicon): ${logoUrl}`);
                        } catch {
                            if (images.favicon.startsWith("http://") || images.favicon.startsWith("https://")) {
                                logoUrl = images.favicon;
                                console.log(`  ✅ Found logo (favicon): ${logoUrl}`);
                            }
                        }
                    }
                }
            }

            if (!logoUrl) {
                console.log(`  ⚠️  No logo found for ${brand}`);
            }

        } catch (error) {
            console.error(
                `  ❌ Error processing ${brand}:`,
                error instanceof Error ? error.message : String(error)
            );
            // Continue with null logo
        }

        // Update or add the brand logo entry
        const existingIndex = brandLogos.findIndex(b => b.brand === brand);
        if (existingIndex >= 0 && brandLogos[existingIndex]) {
            brandLogos[existingIndex]!.logo = logoUrl;
        } else {
            brandLogos.push({ brand, logo: logoUrl });
        }

        // Save progress after each brand
        try {
            await Bun.write(outputFile, JSON.stringify(brandLogos, null, 2));
            const foundLogos = brandLogos.filter(b => {
                if (!b.logo || typeof b.logo !== "string") return false;
                return !isPlaceholderImage(b.logo);
            }).length;
            console.log(`  💾 Progress saved: ${foundLogos}/${totalBrands} brands with valid logos\n`);
        } catch (writeError) {
            console.error("  ❌ Error writing to file:", writeError);
        }

        // Wait before next request to respect rate limits (except for last brand)
        if (i < brandsToProcess.length - 1) {
            console.log(`  ⏳ Waiting ${delayMs / 1000}s before next request...\n`);
            await Bun.sleep(delayMs);
        }
    }

    const validLogos = brandLogos.filter(b => {
        if (!b.logo || typeof b.logo !== "string") return false;
        return !isPlaceholderImage(b.logo);
    }).length;
    const invalidLogos = brandLogos.filter(b => {
        if (!b.logo || typeof b.logo !== "string") return false;
        return isPlaceholderImage(b.logo);
    }).length;
    const missingLogos = brandLogos.filter(b => b.logo === null).length;

    console.log(`\n✅ Completed! Processed ${brandLogos.length} brands.`);
    console.log(`   ✅ Valid logos: ${validLogos}`);
    console.log(`   ⚠️  Placeholder logos: ${invalidLogos}`);
    console.log(`   ❌ Missing logos: ${missingLogos}`);
    console.log(`\nResults saved to: ${outputFile}`);
    
    return brandLogos;
}

// Uncomment to run:
await getBrandLogos();