import type { SimpleProductType } from "./filter";
import { firecrawl } from "./firecrawl";

export interface ProductWithUrl extends SimpleProductType {
	url: string;
}

const searchProducts = async () => {
	const productsWithUrl: ProductWithUrl[] = [];
	const products = (await Bun.file(
		"./products/filtered.json",
	).json()) as SimpleProductType[];
	const totalProducts = products.length;
	const delayMs = 13000; // 13 seconds between requests (5 requests/min = 12s, adding 1s buffer)
	const outputFile = "./products/search.json";

	for (let i = 0; i < products.length; i++) {
		const product = products[i];
		if (!product) continue;

		console.log(`Searching product ${i + 1}/${totalProducts}: ${product.name}`);

		let url = "";
		try {
			const result = await firecrawl.search(`amazon ${product.name}`, {
				limit: 3,
			});
			console.log("result", result);

			// Type guard: check if first web result has url property (SearchResultWeb vs Document)
			const firstWebResult = result?.web?.[0];
			url = firstWebResult && "url" in firstWebResult ? firstWebResult.url : "";
		} catch (error) {
			console.error(
				`Error searching for product ${i + 1}/${totalProducts} (${product.name}):`,
				error instanceof Error ? error.message : String(error),
			);
			// Continue with empty URL if request fails
		}

		productsWithUrl.push({
			name: product.name,
			price: product.price,
			brand: product.brand,
			url,
		});

		// Write to file after each request to preserve progress
		try {
			await Bun.write(outputFile, JSON.stringify(productsWithUrl, null, 2));
			console.log(
				`Saved progress: ${productsWithUrl.length}/${totalProducts} products`,
			);
		} catch (writeError) {
			console.error("Error writing to file:", writeError);
		}

		// Wait before next request to respect rate limit (except for last product)
		if (i < products.length - 1) {
			console.log(`Waiting ${delayMs / 1000}s before next request...`);
			await Bun.sleep(delayMs);
		}
	}

	console.log(`Completed! Processed ${productsWithUrl.length} products.`);
};
// searchProducts();

const refineSearchedProducts = async () => {
	const products = (await Bun.file(
		"./products/search.json",
	).json()) as ProductWithUrl[];
	const totalProducts = products.length;
	const delayMs = 13000; // 13 seconds between requests (5 requests/min = 12s, adding 1s buffer)
	const outputFile = "./products/product-urls.json";

	let refinedCount = 0;

	for (let i = 0; i < products.length; i++) {
		const product = products[i];
		if (!product) continue;

		// Only refine products with search page URLs
		if (product.url.includes("s?k=")) {
			console.log(
				`Refining product ${i + 1}/${totalProducts}: ${product.brand} ${product.name}`,
			);

			try {
				const result = await firecrawl.search(
					`amazon ${product.brand} ${product.name}`,
					{
						limit: 3,
					},
				);
				console.log("result", result);

				// Type guard: check if first web result has url property (SearchResultWeb vs Document)
				const firstWebResult = result?.web?.[0];
				const newUrl =
					firstWebResult && "url" in firstWebResult
						? firstWebResult.url
						: product.url; // Keep original if no new URL found

				// Only update if we got a non-search-page URL
				if (newUrl && !newUrl.includes("s?k=")) {
					product.url = newUrl;
					refinedCount++;
					console.log(`Updated URL for: ${product.name}`);
				} else {
					console.log(
						`No better URL found for: ${product.name}, keeping original`,
					);
				}
			} catch (error) {
				console.error(
					`Error refining product ${i + 1}/${totalProducts} (${product.name}):`,
					error instanceof Error ? error.message : String(error),
				);
				// Keep original URL if request fails
			}

			// Write to file after each refinement to preserve progress
			try {
				await Bun.write(outputFile, JSON.stringify(products, null, 2));
				console.log(
					`Saved progress: Refined ${refinedCount} products, ${totalProducts} total products`,
				);
			} catch (writeError) {
				console.error("Error writing to file:", writeError);
			}

			// Wait before next request to respect rate limit (except for last product)
			if (i < products.length - 1) {
				console.log(`Waiting ${delayMs / 1000}s before next request...`);
				await Bun.sleep(delayMs);
			}
		}
	}

	// Final write to ensure all products are saved
	try {
		await Bun.write(outputFile, JSON.stringify(products, null, 2));
		console.log(
			`Completed! Refined ${refinedCount} products. Saved ${totalProducts} products to ${outputFile}`,
		);
	} catch (writeError) {
		console.error("Error writing to file:", writeError);
	}
};
refineSearchedProducts();