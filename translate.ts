import { google } from "@ai-sdk/google";
import { streamText } from "ai";
import { z } from "zod";

export type Product = {
    name: string;
    price: number;
    amount: string;
    images: string[];
    potency: string;
    benefits: string;
    how_to_use: string;
    dailyIntake: string;
    description: string;
    ingredients: string[];
    weightGrams: number;
    url: string;
    scrapedAt: string;
    imagesScrapedAt: string;
    scrapeError: boolean;
    scrapeErrorMsg: string;
    brand?: string;
    slug?: string;
}

export type TranslatedProduct = Omit<Product, "scrapedAt" | "imagesScrapedAt" | "scrapeError" | "scrapeErrorMsg" | "dailyIntake"> & {
    potency: string;
    benefits: string;
    how_to_use: string;
    servingSize: string;
    description: string;
    ingredients: string[];
}

const translationSchema = z.object({
    potency: z.string(),
    benefits: z.string(),
    how_to_use: z.string(),
    servingSize: z.string(),
    description: z.string(),
    ingredients: z.array(z.string()),
});

// Rate limit: 10 RPM = 1 request per 6 seconds minimum
const RATE_LIMIT_MIN_MS = 6000;
const MAX_RETRIES = 3;
const RETRY_DELAY_MS = 2000;

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

// Ensures minimum time between requests, accounting for request duration
const enforceRateLimit = async (requestStartTime: number) => {
    const elapsed = Date.now() - requestStartTime;
    const remaining = RATE_LIMIT_MIN_MS - elapsed;
    if (remaining > 0) {
        await sleep(remaining);
    }
};

// Fetch image and convert to base64 data URL
const fetchImageAsDataUrl = async (imageUrl: string): Promise<string | null> => {
    try {
        const response = await fetch(imageUrl);
        if (!response.ok) {
            return null;
        }
        const arrayBuffer = await response.arrayBuffer();
        const base64 = Buffer.from(arrayBuffer).toString("base64");
        const contentType = response.headers.get("content-type") || "image/jpeg";
        return `data:${contentType};base64,${base64}`;
    } catch (error) {
        console.warn(`Failed to fetch image ${imageUrl}: ${error instanceof Error ? error.message : String(error)}`);
        return null;
    }
};

export const translate = async (product: Product, retryCount = 0): Promise<TranslatedProduct> => {
    try {
        // Try to fetch the first product image for label verification
        let imageDataUrl: string | null = null;
        const secondImage = product.images && product.images.length > 1 ? product.images[1] : null;
        if (secondImage) {
            imageDataUrl = await fetchImageAsDataUrl(secondImage);
            if (imageDataUrl) {
                console.log(`   📷 Using product image for label verification`);
            }
        }

        // Build message content with optional image
        const amazonUrl = product.url || "";
        const promptText = `You are translating product information to Mongolian. Extract ALL information from image and web sources only.

PRODUCT NAME: "${product.name}"

SOURCE PRIORITY (use in this order):
1. Product image label (if provided) - EXACT text from label
2. Amazon product page (via URL Context tool)
3. Google search results for official sources

VERIFICATION WORKFLOW:
Step 1 - Image Analysis (if image provided):
- Read ALL visible text on product label/bottle
- Extract EXACT dosage instructions, serving size, ingredients list
- Note potency/strength, benefits, and description from label
- Do NOT paraphrase - use exact wording from label

Step 2 - Amazon Page Research:
- Use URL Context tool to read: ${amazonUrl}
- Extract: product description, ingredients, dosage instructions, benefits
- Look for "Product Details", "Ingredients", "Directions" sections
- Verify potency/strength matches image label (if image available)

Step 3 - Internet Verification:
- Search Google for: "${product.name}" official product information
- Prioritize manufacturer websites, medical databases, verified listings
- Cross-reference with image and Amazon data
- If conflicts exist, trust: Official sources > Image label > Amazon

Step 4 - Translation Rules:
- Translate all verified information to natural Mongolian
- Keep technical units untranslated: "IU", "mcg", "mg", "g", "ml"
- Maintain professional medical/supplement terminology
- Replace generic phrases like "Take as directed" with actual instructions from label/research
- for how_to_use follow the dailyIntake format "x капсул  хоолны дараа" "
- Ensure ingredients array contains individual ingredient names (not comma-separated string)

GUARDRAILS:
- Extract ALL information from image and web sources - do not make assumptions
- If image shows different info than Amazon/Google, prioritize image label data
- If Amazon/Google shows different info, use most authoritative source
- All fields must be in Mongolian except technical units
- Ingredients must be array of strings, not single string
- Serving size must be specific (e.g., "x капсул") not generic
- If information is missing from all sources, use best available source but note uncertainty

OUTPUT FORMAT:
Return ONLY valid JSON object - no markdown, no code blocks, no explanations:
{"potency": "string", "benefits": "string", "how_to_use": "string", "servingSize": "string", "description": "string", "ingredients": ["string"]}`;

        // Build message content array - use proper union types
        const messageParts: Array<{ type: "text"; text: string } | { type: "image"; image: string }> = [
            {
                type: "text",
                text: promptText,
            },
        ];

        // Add image if available
        if (imageDataUrl) {
            messageParts.push({
                type: "image",
                image: imageDataUrl,
            });
        }

        let fullText = "";
        const shownSteps = new Set<string>();
        let isFirstChunk = true;
        
        console.log(`   🖼️  Step 1: Analyzing product image (if provided)...`);
        
        const result = streamText({
            model: google("gemini-2.5-flash"),
            tools: {
                googleSearch: google.tools.googleSearch({}),
                url_context: google.tools.urlContext({}),
            },
            messages: [
                {
                    role: "user",
                    content: messageParts,
                },
            ],
        });

        // Stream each token as it's generated
        console.log(`   📝 Generating response (streaming tokens):\n`);
        process.stdout.write("   ");
        
        for await (const chunk of result.textStream) {
            fullText += chunk;
            
            // Write each token immediately
            process.stdout.write(chunk);
            
            // Track if this is the first chunk to show we've started
            if (isFirstChunk) {
                isFirstChunk = false;
            }
        }
        
        // Newline after streaming completes
        console.log("\n");
        
        // Get the full result to check for tool calls and show steps
        const fullResult = await result;
        const steps = await fullResult.steps;
        
        // Show tool call progress
        if (steps && steps.length > 0) {
            for (const step of steps) {
                if (step.toolCalls && step.toolCalls.length > 0) {
                    for (const toolCall of step.toolCalls) {
                        if (toolCall.toolName === "googleSearch" && !shownSteps.has("googleSearch")) {
                            console.log(`   🔍 Step 2a: Searching Google for "${product.name}"...`);
                            shownSteps.add("googleSearch");
                        } else if (toolCall.toolName === "url_context" && !shownSteps.has("url_context")) {
                            console.log(`   📄 Step 2b: Reading Amazon page for accurate details...`);
                            shownSteps.add("url_context");
                        }
                    }
                }
            }
            
            if (shownSteps.has("googleSearch") || shownSteps.has("url_context")) {
                console.log(`   ✅ Step 2: Internet research completed`);
            }
        }
        
        console.log(`   ✍️  Step 3: Translating verified information to Mongolian...`);
        console.log(`   📝 Step 4: Formatting JSON output...`);

        // Extract JSON from the response (handle markdown code blocks if present)
        let jsonText = fullText.trim();
        
        // Remove markdown code blocks if present
        if (jsonText.startsWith("```json")) {
            jsonText = jsonText.replace(/^```json\s*/, "").replace(/\s*```$/, "");
        } else if (jsonText.startsWith("```")) {
            jsonText = jsonText.replace(/^```\s*/, "").replace(/\s*```$/, "");
        }
        
        // Try to find JSON object in the text if it's embedded
        const jsonMatch = jsonText.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
            jsonText = jsonMatch[0];
        }
        
        const json = JSON.parse(jsonText);
        const translatedObject = translationSchema.parse(json);
        // Merge translated fields with original product, excluding specified fields
        const translatedProduct: TranslatedProduct = {
            name: product.name,
            price: product.price,
            amount: product.amount,
            images: product.images,
            potency: translatedObject.potency,
            benefits: translatedObject.benefits,
            how_to_use: translatedObject.how_to_use,
            servingSize: translatedObject.servingSize,
            description: translatedObject.description,
            ingredients: translatedObject.ingredients,
            weightGrams: product.weightGrams,
            url: product.url,
            ...(product.brand && { brand: product.brand }),
            ...(product.slug && { slug: product.slug }),
        };

        return translatedProduct;
    } catch (error) {
        if (retryCount < MAX_RETRIES) {
            console.warn(`[RETRY ${retryCount + 1}/${MAX_RETRIES}] Error translating product "${product.name}": ${error instanceof Error ? error.message : String(error)}`);
            await sleep(RETRY_DELAY_MS * (retryCount + 1)); // Exponential backoff
            return translate(product, retryCount + 1);
        }
        throw error;
    }
};

const saveTranslatedProducts = async (products: TranslatedProduct[]) => {
    await Bun.write("products-translated-final-final.json", JSON.stringify(products, null, 2));
};

// Check if a product needs retranslation (only if fields match original exactly)
const needsRetranslation = (translated: TranslatedProduct, original: Product): boolean => {
    // Only check if translated fields exactly match original (most reliable indicator of untranslated content)
    // This avoids false positives from technical terms, product names, etc. that may contain English
    // Note: potency is excluded because it often contains just technical units (e.g., "50mg") that should remain the same
    if (translated.benefits === original.benefits ||
        translated.how_to_use === original.how_to_use ||
        translated.description === original.description) {
        return true;
    }
    
    return false;
};

const loadExistingTranslations = async (): Promise<Map<number, TranslatedProduct>> => {
    try {
        const existing = await Bun.file("products-translated-final-final.json").json() as TranslatedProduct[];
        const map = new Map<number, TranslatedProduct>();
        existing.forEach((product, index) => {
            map.set(index, product);
        });
        return map;
    } catch {
        return new Map();
    }
};

const loadErrorLog = async (): Promise<Set<number>> => {
    try {
        const errors = await Bun.file("translation-errors.json").json() as Array<{ index: number; product: string; error: string }>;
        return new Set(errors.map(e => e.index));
    } catch {
        return new Set();
    }
};

const main = async () => {
    const products = await Bun.file("product-final-final.json").json() as Product[];
    const existingTranslations = await loadExistingTranslations();
    const errorLog = await loadErrorLog();
    // Initialize with existing translations to maintain order
    const translatedProducts: TranslatedProduct[] = [];
    
    const total = products.length;
    let successCount = 0;
    let errorCount = 0;
    let retryCount = 0;
    const errors: Array<{ index: number; product: string; error: string }> = [];

    console.log(`\n🚀 Starting translation of ${total} products...`);
    if (errorLog.size > 0) {
        console.log(`   📋 Found ${errorLog.size} products in error log that will be retried\n`);
    } else {
        console.log();
    }

    for (let i = 0; i < total; i++) {
        const product = products[i];
        if (!product) {
            console.warn(`[${i + 1}/${total}] ⚠️  Product at index ${i} is undefined, skipping...`);
            // Push a placeholder or skip - need to maintain array length
            continue;
        }

        // Check if already translated and valid
        const existing = existingTranslations.get(i);
        if (existing) {
            // Only retry if translation is invalid (needs retranslation)
            // Don't retry just because it's in error log - error log is historical
            const needsRetry = needsRetranslation(existing, product);
            
            if (needsRetry) {
                retryCount++;
                console.log(`[${i + 1}/${total}] 🔄 Retrying (needs retranslation): ${product.name}`);
                // Continue to translate this product - will replace existing below
            } else {
                translatedProducts.push(existing);
                console.log(`[${i + 1}/${total}] ✅ Skipped (already translated): ${product.name}`);
                continue;
            }
        } else if (errorLog.has(i)) {
            // Product not in existing translations but was in error log - retry it
            retryCount++;
            console.log(`[${i + 1}/${total}] 🔄 Retrying (was in error log): ${product.name}`);
        }

        const requestStartTime = Date.now();
        try {
            console.log(`[${i + 1}/${total}] 🔄 Translating: ${product.name}`);
            const translated = await translate(product);
            const requestDuration = Date.now() - requestStartTime;
            
            translatedProducts.push(translated);
            successCount++;

            // Save after each successful translation
            await saveTranslatedProducts(translatedProducts);
            console.log(`[${i + 1}/${total}] ✅ Saved: ${product.name} (${requestDuration}ms)`);

            // Rate limiting: ensure minimum 6 seconds between requests (accounting for request duration)
            if (i < total - 1) {
                await enforceRateLimit(requestStartTime);
            }
        } catch (error) {
            const requestDuration = Date.now() - requestStartTime;
            errorCount++;
            const errorMsg = error instanceof Error ? error.message : String(error);
            errors.push({ index: i, product: product.name, error: errorMsg });
            console.error(`[${i + 1}/${total}] ❌ Error: ${product.name} - ${errorMsg} (${requestDuration}ms)`);
            
            // Still save progress even on error (with original untranslated data)
            const { scrapedAt, imagesScrapedAt, scrapeError, scrapeErrorMsg, dailyIntake, ...rest } = product;
            const fallbackProduct: TranslatedProduct = {
                ...rest,
                servingSize: dailyIntake,
            };
            translatedProducts.push(fallbackProduct);
            await saveTranslatedProducts(translatedProducts);

            // Rate limiting: still enforce rate limit even on error (accounting for request duration)
            if (i < total - 1) {
                await enforceRateLimit(requestStartTime);
            }
        }
    }

    console.log(`\n📊 Translation Summary:`);
    console.log(`   Total: ${total}`);
    console.log(`   ✅ Success: ${successCount}`);
    console.log(`   🔄 Retried: ${retryCount}`);
    console.log(`   ❌ Errors: ${errorCount}`);
    
    if (errors.length > 0) {
        console.log(`\n❌ Errors encountered:`);
        errors.forEach(({ index, product, error }) => {
            console.log(`   [${index + 1}] ${product}: ${error}`);
        });
        await Bun.write("translation-errors.json", JSON.stringify(errors, null, 2));
    }

    console.log(`\n💾 Final save completed: products-translated.json`);
};

main().catch(console.error);