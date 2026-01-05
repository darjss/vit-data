export interface SimpleProductType {
	name: string;
	price: number;
	brand: string;
}

interface ProductSignature {
	normalizedBrand: string;
	potency: string;
	packSize: string;
	form: string;
	price: number;
}

// Brand normalization map
const brandNormalizations: Record<string, string> = {
	"now foods": "now",
	now: "now",
	microingredients: "microingredients",
	"micro ingredients": "microingredients",
	naturebell: "naturebell",
	nutricost: "nutricost",
	"doctor's best": "doctor's best",
	"doctor's recipes": "doctor's recipes",
	"double wood supplements": "double wood supplements",
	carlson: "carlson",
	"mary ruth's": "mary ruth's",
	"maryruth's": "mary ruth's",
	herbamama: "herbamama",
	"herba mama": "herbamama",
	kal: "kal",
	"life extension": "life extension",
	"nordic naturals": "nordic naturals",
	"jarrow formulas": "jarrow formulas",
	"natural factors": "natural factors",
	"renue by science": "renue by science",
	"zazzee naturals": "zazzee naturals",
	zazzee: "zazzee naturals",
	"better body foods": "better body foods",
	"california gold nutrition": "california gold nutrition",
	naturesplus: "naturesplus",
	"natures plus": "naturesplus",
	"physician's choice": "physician's choice",
	codeage: "codeage",
	"wholesome story": "wholesome story",
	"vital nutrients": "vital nutrients",
	culturelle: "culturelle",
	lovesbug: "lovebug",
	lovebug: "lovebug",
	supersmart: "supersmart",
	"super smart": "supersmart",
	nutribiotic: "nutribiotic",
	nutriflair: "nutriflair",
	nutrivein: "nutrivein",
	carlyle: "carlyle",
	dealsupplement: "deal supplement",
	"deal supplement": "deal supplement",
	"doctor recommended supplements": "doctor recommended supplements",
	"healths harmony": "healths harmony",
	"health's harmony": "healths harmony",
	"j. crow's": "j. crow's",
	detoxadine: "detoxadine",
	"terry naturally": "terry naturally",
	sambugra: "sambugra",
	sharoaid: "sharoaid",
	berrilys: "berrilys",
	"quality of life": "quality of life",
	"a.c. grace company": "a.c. grace company",
	organika: "organika",
	"further food": "further food",
	silverpeaks: "silverpeaks",
	truheight: "truheight",
	"bioteque lab": "bioteque lab",
	bioptimizers: "bioptimizers",
	"new age": "new age",
	"immortal herbs": "immortal herbs",
	zemvelo: "zemvelo",
	nutriissa: "nutriissa",
	beworths: "beworths",
	"bio vitalica": "bio vitalica",
	mega: "mega",
	"heritage store": "heritage store",
	"heritage store 1969": "heritage store",
	"asquared nutrition": "asquared nutrition",
	"a squared nutrition": "asquared nutrition",
	maaci: "maaci",
	basigano: "basigano",
	"dimmak herbs": "dimmak herbs",
	naturewise: "naturewise",
	"nature's bounty": "nature's bounty",
	"natures bounty": "nature's bounty",
	sveikata: "sveikata",
	"wellness extract": "wellness extract",
	hannatto: "hannatto",
	magtein: "magtein",
};

/**
 * Normalizes brand names to handle variations
 */
function normalizeBrand(brand: string): string {
	const normalized = brand.toLowerCase().trim();
	return brandNormalizations[normalized] || normalized;
}

/**
 * Extracts potency information from product name
 * Looks for patterns like "5000 iu", "100 mcg", "2000 mg", etc.
 */
function extractPotency(name: string): string {
	const potencyPatterns = [
		// IU patterns
		/(\d{1,3}(?:,\d{3})*(?:\.\d+)?)\s*(?:iu|IU)/gi,
		// mcg patterns
		/(\d{1,3}(?:,\d{3})*(?:\.\d+)?)\s*(?:mcg|MCG)/gi,
		// mg patterns
		/(\d{1,3}(?:,\d{3})*(?:\.\d+)?)\s*(?:mg|MG)/gi,
		// g patterns (for larger amounts)
		/(\d{1,3}(?:,\d{3})*(?:\.\d+)?)\s*(?:g|G)(?!\s*(?:free|gluten|dairy|soy))/gi,
	];

	const potencies: string[] = [];

	for (const pattern of potencyPatterns) {
		const matches = name.matchAll(pattern);
		for (const match of matches) {
			if (match[1] && match[0]) {
				const value = match[1].replace(/,/g, "");
				const unit = match[0].toLowerCase().replace(value, "").trim();
				potencies.push(`${value}${unit}`);
			}
		}
	}

	// Sort and join to create consistent signature
	return potencies.sort().join("|") || "no-potency";
}

/**
 * Extracts pack size from product name
 * Looks for patterns like "240 softgels", "300 capsules", "1 lb", "500 g", etc.
 */
function extractPackSize(name: string): string {
	// Pattern for count + unit (e.g., "240 softgels", "300 capsules")
	const countPattern =
		/(\d{1,4}(?:,\d{3})*)\s*(softgels|capsules|tablets|gummies|lozenges|drops|packets|sticks|servings|count|caps|veg\s*caps|veggie\s*caps|chewables|chewable\s*tablets)/gi;

	// Pattern for weight/volume (e.g., "1 lb", "500 g", "2.2 lb", "8 fl oz")
	const weightPattern =
		/(\d{1,3}(?:\.\d+)?)\s*(?:lb|oz|g|kg|ml|fl\s*oz|grams?|pounds?|kilograms?|milliliters?|ounces?)/gi;

	// Try count pattern first
	const countMatch = name.match(countPattern);
	if (countMatch) {
		const match = countMatch[0];
		const number = match.replace(/,/g, "").replace(/[^\d.]/g, "");
		const unit = match.replace(/[\d,.\s]/g, "").toLowerCase();
		return `${number}${unit}`;
	}

	// Try weight pattern
	const weightMatch = name.match(weightPattern);
	if (weightMatch) {
		const match = weightMatch[0];
		const number = match.replace(/[^\d.]/g, "");
		const unit = match.replace(/[\d.\s]/g, "").toLowerCase();
		return `${number}${unit}`;
	}

	return "no-pack-size";
}

/**
 * Extracts form type from product name
 * Major forms: gummy, softgel, capsule, tablet, powder, liquid, lozenge, drop, etc.
 */
function extractForm(name: string): string {
	const formPatterns = [
		/gummies?/gi,
		/softgels?/gi,
		/capsules?/gi,
		/tablets?/gi,
		/powder/gi,
		/liquid/gi,
		/lozenges?/gi,
		/drops?/gi,
		/packets?/gi,
		/sticks?/gi,
		/chewables?/gi,
		/chewable\s*tablets?/gi,
		/veg\s*caps?/gi,
		/veggie\s*caps?/gi,
	];

	const lowerName = name.toLowerCase();

	for (const pattern of formPatterns) {
		if (pattern.test(lowerName)) {
			const match = lowerName.match(pattern)?.[0];
			if (match) {
				// Normalize form names
				if (match.includes("gumm")) return "gummy";
				if (match.includes("softgel")) return "softgel";
				if (match.includes("capsule") || match.includes("cap"))
					return "capsule";
				if (match.includes("tablet")) return "tablet";
				if (match.includes("powder")) return "powder";
				if (match.includes("liquid")) return "liquid";
				if (match.includes("lozenge")) return "lozenge";
				if (match.includes("drop")) return "drop";
				if (match.includes("packet")) return "packet";
				if (match.includes("stick")) return "stick";
				if (match.includes("chewable")) return "chewable";
			}
		}
	}

	return "unknown-form";
}

/**
 * Generates a product signature for comparison
 */
function generateSignature(product: SimpleProductType): ProductSignature {
	return {
		normalizedBrand: normalizeBrand(product.brand),
		potency: extractPotency(product.name),
		packSize: extractPackSize(product.name),
		form: extractForm(product.name),
		price: product.price,
	};
}

/**
 * Normalizes product name for fallback comparison
 * Removes extra words, normalizes spacing, converts to lowercase
 */
function normalizeProductName(name: string): string {
	return name
		.toLowerCase()
		.replace(/\s+/g, " ")
		.replace(/[^\w\s]/g, "")
		.replace(
			/\b(gmo\s+free|gluten\s+free|dairy\s+free|soy\s+free|lab\s+tested|dietary\s+supplement|made\s+with)\b/gi,
			"",
		)
		.replace(/\s+/g, " ")
		.trim();
}

/**
 * Creates a unique key from signature for grouping
 * Uses normalized product name as fallback when key attributes are missing
 */
function signatureKey(
	signature: ProductSignature,
	productName: string,
): string {
	const baseKey = `${signature.normalizedBrand}|${signature.potency}|${signature.packSize}|${signature.form}|${signature.price}`;

	// If potency or pack size is missing, include normalized name to avoid false duplicates
	if (
		signature.potency === "no-potency" ||
		signature.packSize === "no-pack-size"
	) {
		const normalizedName = normalizeProductName(productName);
		return `${baseKey}|${normalizedName}`;
	}

	return baseKey;
}

/**
 * Removes duplicates from products array
 */
async function removeDuplicates() {
	const products = (await Bun.file(
		"./products/filtered.json",
	).json()) as SimpleProductType[];

	console.log(
		`Starting duplicate detection with ${products.length} products...`,
	);

	const signatureMap = new Map<string, SimpleProductType>();
	const duplicates: SimpleProductType[] = [];
	const kept: SimpleProductType[] = [];

	for (const product of products) {
		const signature = generateSignature(product);
		const key = signatureKey(signature, product.name);

		if (signatureMap.has(key)) {
			// This is a duplicate
			duplicates.push(product);
		} else {
			// First occurrence - keep it
			signatureMap.set(key, product);
			kept.push(product);
		}
	}

	console.log(`\nDuplicate Detection Results:`);
	console.log(`- Total products: ${products.length}`);
	console.log(`- Duplicates found: ${duplicates.length}`);
	console.log(`- Products kept: ${kept.length}`);
	console.log(
		`- Reduction: ${((duplicates.length / products.length) * 100).toFixed(2)}%`,
	);

	// Write deduplicated products back
	await Bun.write("./products/filtered.json", JSON.stringify(kept, null, 2));
	console.log(`\nDeduplicated products written to products/filtered.json`);

	// Write duplicates report
	if (duplicates.length > 0) {
		await Bun.write(
			"./products/duplicates-removed.json",
			JSON.stringify(duplicates, null, 2),
		);
		console.log(
			`Duplicates report written to products/duplicates-removed.json`,
		);
	}

	return {
		total: products.length,
		duplicates: duplicates.length,
		kept: kept.length,
	};
}

// Run duplicate removal
removeDuplicates().catch(console.error);
