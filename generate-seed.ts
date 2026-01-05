interface Brand {
  brand: string;
  logo: string | null;
}

interface Product {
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
  brand: string;
  slug: string;
}

// Category keyword mappings
const categoryKeywords: Record<string, string[]> = {
  "Vitamins": ["vitamin", "витамин", "vitamin d", "vitamin c", "vitamin b", "vitamin k", "vitamin e", "vitamin a", "coq10", "coenzyme"],
  "Minerals": ["mineral", "минерал", "zinc", "iron", "calcium", "magnesium", "selenium", "copper", "manganese", "chromium", "boron", "цинк", "төмөр", "кальци", "магни"],
  "Probiotics": ["probiotic", "probiotic", "бактери", "lactobacillus", "bifidobacterium", "gut flora", "digestive bacteria"],
  "Omega-3 & Fish Oils": ["omega", "fish oil", "epa", "dha", "omega-3", "omega 3", "fish oil", "krill"],
  "Herbal Supplements": ["herbal", "turmeric", "ashwagandha", "elderberry", "mullein", "ginseng", "echinacea", "milk thistle", "ginger", "garlic", "echinacea", "valerian"],
  "Multivitamins": ["multivitamin", "multi-vitamin", "multi vitamin", "complete nutrition", "daily vitamin"],
  "Digestive Health": ["digestive", "enzyme", "digestion", "digestive enzyme", "lactase", "protease", "amylase", "lipase", "betaine", "hcl"]
};

// Escape SQL string (replace single quotes with double single quotes)
function escapeSql(str: string | null | undefined): string {
  if (!str) return "NULL";
  return `'${str.replace(/'/g, "''")}'`;
}

// Escape JSON string for SQL (JSON uses double quotes, but we need to escape single quotes in values)
function escapeJsonForSql(jsonStr: string): string {
  // Ensure we have a valid JSON string
  if (!jsonStr || jsonStr.trim() === '') {
    return `'[]'`;
  }
  // Replace single quotes with double single quotes for SQL string escaping
  // JSON itself uses double quotes, so we just need to escape any single quotes in the values
  // Also escape backslashes which are special in SQL strings
  return `'${jsonStr.replace(/\\/g, '\\\\').replace(/'/g, "''")}'`;
}

// Generate slug from name if not provided
function generateSlug(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

// Extract numeric value from servingSize string (e.g., "1 капсул" -> 1, "2 таблет" -> 2)
function extractDailyIntake(servingSize: string | undefined): number {
  if (!servingSize) return 1;
  
  // Try to extract the first number from the string
  const match = servingSize.match(/\d+/);
  if (match) {
    const num = parseInt(match[0], 10);
    return num > 0 ? num : 1;
  }
  
  // Default to 1 if no number found
  return 1;
}

// Auto-categorize product based on keywords
function categorizeProduct(product: Product): string {
  const searchText = `${product.name} ${product.description} ${product.benefits}`.toLowerCase();
  
  // Check each category
  for (const [category, keywords] of Object.entries(categoryKeywords)) {
    for (const keyword of keywords) {
      if (searchText.includes(keyword.toLowerCase())) {
        return category;
      }
    }
  }
  
  // Default to Vitamins if no match
  return "Vitamins";
}

// Generate basic tags from benefits and description
function generateTags(product: Product): string {
  const text = `${product.benefits} ${product.description}`.toLowerCase();
  const tags: string[] = [];
  
  // Common tag keywords
  const tagKeywords: Record<string, string[]> = {
    "immune": ["дархлаа", "immune", "immunity"],
    "bone": ["яс", "bone", "calcium", "кальци"],
    "heart": ["зүрх", "heart", "cardiovascular", "cardiac"],
    "energy": ["эрч хүч", "energy", "эрч", "хүч"],
    "sleep": ["унтах", "sleep", "унтлага"],
    "stress": ["стресс", "stress", "сэтгэл"],
    "digestive": ["хоол боловсруулах", "digestive", "digestion", "хоол"],
    "antioxidant": ["антиоксидант", "antioxidant"],
    "joint": ["үе мөч", "joint", "arthritis"],
    "skin": ["арьс", "skin", "арьсны"],
    "brain": ["тархи", "brain", "cognitive", "memory"],
    "muscle": ["булчин", "muscle", "булчингийн"]
  };
  
  for (const [tag, keywords] of Object.entries(tagKeywords)) {
    for (const keyword of keywords) {
      if (text.includes(keyword.toLowerCase()) && !tags.includes(tag)) {
        tags.push(tag);
        break;
      }
    }
  }
  
  // Limit to 4 tags max
  return JSON.stringify(tags.slice(0, 4));
}

// Generate SEO title from product name (truncate to ~60 chars)
function generateSeoTitle(name: string): string {
  if (name.length <= 60) return name;
  return name.substring(0, 57) + "...";
}

// Generate SEO description from description (truncate to ~160 chars)
function generateSeoDescription(description: string): string {
  if (description.length <= 160) return description;
  return description.substring(0, 157) + "...";
}

// Truncate string to max length (for VARCHAR fields)
function truncateString(str: string | null | undefined, maxLength: number): string {
  if (!str) return "";
  if (str.length <= maxLength) return str;
  return str.substring(0, maxLength);
}

// Normalize brand name for matching
function normalizeBrandName(name: string): string {
  return name
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

// Match brand variations (e.g., "NOW" vs "NOW Foods")
function matchBrand(brandName: string, brandMap: Map<string, Brand>): Brand | null {
  const normalized = normalizeBrandName(brandName);
  
  // Exact match
  for (const [key, brand] of brandMap.entries()) {
    if (normalizeBrandName(key) === normalized) {
      return brand;
    }
  }
  
  // Partial match (e.g., "NOW" matches "NOW Foods")
  for (const [key, brand] of brandMap.entries()) {
    const keyNormalized = normalizeBrandName(key);
    if (keyNormalized.includes(normalized) || normalized.includes(keyNormalized)) {
      return brand;
    }
  }
  
  return null;
}

function generateRandomBoolean(): boolean {
  return Math.random() < 0.9;
}

async function main() {
  console.log("Reading brands-final.json...");
  const brandsData = await Bun.file("brands-final.json").json() as Brand[];
  
  console.log("Reading products-translated-final-final.json...");
  const productsData = await Bun.file("products-translated-final-final.json").json() as Product[];
  
  // Create brand map - ensure case-insensitive uniqueness
  const brandMap = new Map<string, Brand>();
  const brandNamesLower = new Map<string, string>(); // lowercase -> original case
  
  for (const brand of brandsData) {
    const lowerName = brand.brand.toLowerCase();
    if (!brandNamesLower.has(lowerName)) {
      brandMap.set(brand.brand, brand);
      brandNamesLower.set(lowerName, brand.brand);
    }
  }
  
  // Collect all unique brands from products
  const productBrands = new Set<string>();
  for (const product of productsData) {
    if (product.brand) {
      productBrands.add(product.brand);
    }
  }
  
  // Add brands from products that aren't in brands-final.json
  for (const brandName of productBrands) {
    const lowerName = brandName.toLowerCase();
    if (!brandNamesLower.has(lowerName)) {
      const matched = matchBrand(brandName, brandMap);
      if (!matched) {
        brandMap.set(brandName, { brand: brandName, logo: null });
        brandNamesLower.set(lowerName, brandName);
      }
    }
  }
  
  // Collect unique categories
  const categories = new Set<string>();
  for (const product of productsData) {
    categories.add(categorizeProduct(product));
  }
  
  // Generate SQL
  let sql = `-- PostgreSQL Compatible Seeding Script
-- Generated from brands-final.json and products-translated-final-final.json
-- Proper foreign key order, all schema fields included

-- Purge existing data in FK-safe order (reverse dependency order)
DELETE FROM ecom_vit_sales;
DELETE FROM ecom_vit_cart_item;
DELETE FROM ecom_vit_payment;
DELETE FROM ecom_vit_order_detail;
DELETE FROM ecom_vit_cart;
DELETE FROM ecom_vit_order;
DELETE FROM ecom_vit_purchase;
DELETE FROM ecom_vit_product_image;
DELETE FROM ecom_vit_product;
DELETE FROM ecom_vit_customer;
DELETE FROM ecom_vit_category;
DELETE FROM ecom_vit_brand;
DELETE FROM ecom_vit_user;

-- Seed Users (keep existing)
INSERT INTO ecom_vit_user (username, is_approved, created_at)
VALUES
  ('admin', true, NOW() - (RANDOM() * INTERVAL '30 days')),
  ('staff1', true, NOW() - (RANDOM() * INTERVAL '30 days')),
  ('staff2', false, NOW() - (RANDOM() * INTERVAL '30 days'));

-- Seed Brands
INSERT INTO ecom_vit_brand (name, logo_url, created_at)
VALUES
`;
  
  // Generate brand INSERT statements - ensure no duplicates
  const brandValues: string[] = [];
  const seenBrands = new Set<string>();
  for (const brand of brandMap.values()) {
    const lowerName = brand.brand.toLowerCase();
    if (!seenBrands.has(lowerName)) {
      seenBrands.add(lowerName);
      const logo = brand.logo ? escapeSql(brand.logo) : "NULL";
      brandValues.push(`  (${escapeSql(brand.brand)}, ${logo}, NOW() - (RANDOM() * INTERVAL '30 days'))`);
    }
  }
  sql += brandValues.join(",\n") + ";\n\n";
  
  // Create brand lookup table
  sql += `-- Create brand lookup table for efficient joins
CREATE TEMP TABLE brand_lookup AS 
SELECT name, id FROM ecom_vit_brand;

-- Seed Categories
INSERT INTO ecom_vit_category (name, created_at)
VALUES
`;
  const categoryValues: string[] = [];
  for (const category of Array.from(categories).sort()) {
    categoryValues.push(`  (${escapeSql(category)}, NOW() - (RANDOM() * INTERVAL '30 days'))`);
  }
  sql += categoryValues.join(",\n") + ";\n\n";
  
  // Create category lookup table
  sql += `-- Create category lookup table for efficient joins
CREATE TEMP TABLE category_lookup AS 
SELECT name, id FROM ecom_vit_category;

`;
  
  // Generate product INSERT statements using INSERT...SELECT with JOINs
  sql += `-- Seed Products (depends on Brands, Categories)
INSERT INTO ecom_vit_product (
  name, slug, description, status, discount, amount, potency, stock, price, 
  daily_intake, category_id, brand_id, tags, is_featured, ingredients, 
  seo_title, seo_description, weight_grams, created_at
)
SELECT 
  v.name, v.slug, v.description, v.status, v.discount, v.amount, v.potency, 
  v.stock, v.price, v.daily_intake, 
  cl.id AS category_id,
  bl.id AS brand_id,
  v.tags::jsonb, v.is_featured, v.ingredients::jsonb, v.seo_title, v.seo_description, 
  v.weight_grams, v.created_at
FROM (VALUES
`;
  
  const productValues: string[] = [];
  for (const product of productsData) {
    const category = categorizeProduct(product);
    const matchedBrand = matchBrand(product.brand, brandMap);
    const brandName = matchedBrand ? matchedBrand.brand : product.brand;
    
    const slug = product.slug || generateSlug(product.name);
    const tags = generateTags(product);
    const seoTitle = generateSeoTitle(product.name);
    const seoDescription = generateSeoDescription(product.description);
    const isFeatured=generateRandomBoolean();
    // Ensure ingredients is a valid array and stringify it
    let ingredientsJson: string;
    try {
      const ingredients = Array.isArray(product.ingredients) ? product.ingredients : [];
      ingredientsJson = JSON.stringify(ingredients);
      // Validate it's valid JSON by parsing it back
      JSON.parse(ingredientsJson);
    } catch (e) {
      console.warn(`Invalid ingredients for product ${product.name}, using empty array`);
      ingredientsJson = "[]";
    }
    
    const dailyIntake = extractDailyIntake(product.servingSize);
    
    // Build VALUES row with category_name and brand_name for JOINs
    productValues.push(
      `  (${escapeSql(product.name)}, ${escapeSql(slug)}, ${escapeSql(product.description)}, 'active', 0, ${escapeSql(product.amount)}, ${escapeSql(product.potency)}, 10, ${product.price}, ${dailyIntake}, ${escapeSql(category)}, ${escapeSql(brandName)}, ${escapeJsonForSql(tags)}, ${isFeatured}, ${escapeJsonForSql(ingredientsJson)}, ${escapeSql(seoTitle)}, ${escapeSql(seoDescription)}, ${product.weightGrams || 0}, NOW() - (RANDOM() * INTERVAL '30 days'))`
    );
  }
  
  sql += productValues.join(",\n") + `
) AS v(name, slug, description, status, discount, amount, potency, stock, price, daily_intake, category_name, brand_name, tags, is_featured, ingredients, seo_title, seo_description, weight_grams, created_at)
JOIN category_lookup cl ON v.category_name = cl.name
JOIN brand_lookup bl ON v.brand_name = bl.name;

-- Create product lookup table for efficient joins
CREATE TEMP TABLE product_lookup AS 
SELECT slug, id FROM ecom_vit_product;

-- Seed Product Images (depends on Products)
INSERT INTO ecom_vit_product_image (product_id, url, is_primary, created_at)
SELECT 
  pl.id AS product_id,
  v.url,
  v.is_primary,
  v.created_at
FROM (VALUES
`;
  
  // Helper function to detect if an image is a thumbnail
  const isThumbnail = (url: string): boolean => {
    return url.includes('-thumbnail.');
  };
  
  const imageValues: string[] = [];
  for (const product of productsData) {
    const slug = product.slug || generateSlug(product.name);
    if (product.images && product.images.length > 0) {
      // Find the first thumbnail to use as primary (for better card performance)
      // If no thumbnail exists, use the first full-size image
      const firstThumbnailIndex = product.images.findIndex(img => isThumbnail(img));
      const firstFullSizeIndex = product.images.findIndex(img => !isThumbnail(img));
      const primaryIndex = firstThumbnailIndex !== -1 ? firstThumbnailIndex : firstFullSizeIndex;
      
      for (let i = 0; i < product.images.length; i++) {
        const imageUrl = product.images[i];
        const isPrimary = i === primaryIndex;
        
        imageValues.push(
          `  (${escapeSql(slug)}, ${escapeSql(imageUrl)}, ${isPrimary}, NOW() - (RANDOM() * INTERVAL '30 days'))`
        );
      }
    }
  }
  
  sql += imageValues.join(",\n") + `
) AS v(product_slug, url, is_primary, created_at)
JOIN product_lookup pl ON v.product_slug = pl.slug;

`;
  
  // Keep existing customers, orders, payments (from original seed.sql)
  sql += `-- Seed Customers (independent table) - Mongolian addresses and phone numbers
INSERT INTO ecom_vit_customer (phone, address, created_at)
VALUES
  (99123456, 'Баянзүрх дүүрэг, 1-р хороо, Нарны гудамж 15, байр 23', NOW() - (RANDOM() * INTERVAL '30 days')),
  (99234567, 'Сонгинохайрхан дүүрэг, 5-р хороо, Чингис хааны өргөн чөлөө 42, байр 8', NOW() - (RANDOM() * INTERVAL '30 days')),
  (99345678, 'Сүхбаатар дүүрэг, 2-р хороо, Энхтайвны өргөн чөлөө 78, байр 12', NOW() - (RANDOM() * INTERVAL '30 days')),
  (99456789, 'Хан-Уул дүүрэг, 3-р хороо, Жуулчны гудамж 34, байр 5', NOW() - (RANDOM() * INTERVAL '30 days')),
  (99567890, 'Баянгол дүүрэг, 4-р хороо, Сэлбийн гудамж 56, байр 19', NOW() - (RANDOM() * INTERVAL '30 days')),
  (99678901, 'Чингэлтэй дүүрэг, 6-р хороо, Олимпийн гудамж 89, байр 7', NOW() - (RANDOM() * INTERVAL '30 days')),
  (99789012, 'Баянзүрх дүүрэг, 7-р хороо, Их наран гудамж 123, байр 45', NOW() - (RANDOM() * INTERVAL '30 days')),
  (99890123, 'Сонгинохайрхан дүүрэг, 8-р хороо, Зайсан гудамж 67, байр 11', NOW() - (RANDOM() * INTERVAL '30 days')),
  (99901234, 'Сүхбаатар дүүрэг, 9-р хороо, Жамъян гүний гудамж 91, байр 3', NOW() - (RANDOM() * INTERVAL '30 days')),
  (99012345, 'Хан-Уул дүүрэг, 10-р хороо, Буддын гудамж 145, байр 28', NOW() - (RANDOM() * INTERVAL '30 days')),
  (99111222, 'Баянгол дүүрэг, 11-р хороо, Цагаан элэгний гудамж 23, байр 14', NOW() - (RANDOM() * INTERVAL '30 days')),
  (99222333, 'Чингэлтэй дүүрэг, 12-р хороо, Нарантуул гудамж 167, байр 9', NOW() - (RANDOM() * INTERVAL '30 days')),
  (99333444, 'Баянзүрх дүүрэг, 13-р хороо, Төв гудамж 201, байр 22', NOW() - (RANDOM() * INTERVAL '30 days')),
  (99444555, 'Сонгинохайрхан дүүрэг, 14-р хороо, Худалдааны төв гудамж 45, байр 6', NOW() - (RANDOM() * INTERVAL '30 days')),
  (99555666, 'Сүхбаатар дүүрэг, 15-р хороо, Соёлын төв гудамж 112, байр 17', NOW() - (RANDOM() * INTERVAL '30 days'));

-- Seed Orders (depends on Customers) - Updated with Mongolian addresses
INSERT INTO ecom_vit_order (order_number, customer_phone, status, address, delivery_provider, total, notes, created_at)
VALUES
  ('A1B2C3D4', 99123456, 'delivered', 'Баянзүрх дүүрэг, 1-р хороо, Нарны гудамж 15, байр 23', 'tu-delivery', 100000, NULL, NOW() - (RANDOM() * INTERVAL '30 days')),
  ('E5F6G7H8', 99234567, 'pending', 'Сонгинохайрхан дүүрэг, 5-р хороо, Чингис хааны өргөн чөлөө 42, байр 8', 'self', 155000, 'Хаалганы ард үлдээх', NOW() - (RANDOM() * INTERVAL '30 days')),
  ('J1K2L3M4', 99345678, 'shipped', 'Сүхбаатар дүүрэг, 2-р хороо, Энхтайвны өргөн чөлөө 78, байр 12', 'avidaa', 120000, NULL, NOW() - (RANDOM() * INTERVAL '30 days')),
  ('N5P6Q7R8', 99456789, 'delivered', 'Хан-Уул дүүрэг, 3-р хороо, Жуулчны гудамж 34, байр 5', 'tu-delivery', 145000, 'Хонх дуудах', NOW() - (RANDOM() * INTERVAL '30 days')),
  ('S1T2U3V4', 99567890, 'cancelled', 'Баянгол дүүрэг, 4-р хороо, Сэлбийн гудамж 56, байр 19', 'self', 85000, 'Харилцагч дуудсан', NOW() - (RANDOM() * INTERVAL '30 days')),
  ('W5X6Y7Z8', 99678901, 'delivered', 'Чингэлтэй дүүрэг, 6-р хороо, Олимпийн гудамж 89, байр 7', 'tu-delivery', 112000, NULL, NOW() - (RANDOM() * INTERVAL '30 days')),
  ('A9B8C7D6', 99789012, 'pending', 'Баянзүрх дүүрэг, 7-р хороо, Их наран гудамж 123, байр 45', 'avidaa', 178000, 'Болгоомжтой ачих', NOW() - (RANDOM() * INTERVAL '30 days')),
  ('E1F2G3H4', 99890123, 'shipped', 'Сонгинохайрхан дүүрэг, 8-р хороо, Зайсан гудамж 67, байр 11', 'self', 93000, NULL, NOW() - (RANDOM() * INTERVAL '30 days')),
  ('I5J6K7L8', 99901234, 'delivered', 'Сүхбаатар дүүрэг, 9-р хороо, Жамъян гүний гудамж 91, байр 3', 'tu-delivery', 234000, 'Харилцагч оройн цагт хүлээн авахыг илүүд үздэг', NOW() - (RANDOM() * INTERVAL '30 days')),
  ('M9N8O7P6', 99012345, 'pending', 'Хан-Уул дүүрэг, 10-р хороо, Буддын гудамж 145, байр 28', 'self', 156000, NULL, NOW() - (RANDOM() * INTERVAL '30 days'));

-- Create order lookup table for efficient joins
CREATE TEMP TABLE order_lookup AS 
SELECT order_number, id FROM ecom_vit_order;

-- Seed Payments (depends on Orders)
INSERT INTO ecom_vit_payment (payment_number, order_id, provider, status, amount, created_at)
SELECT 
  v.payment_number,
  ol.id AS order_id,
  v.provider,
  v.status,
  v.amount,
  v.created_at
FROM (VALUES
  ('A1B2C3D4E5', 'A1B2C3D4', 'transfer', 'success', 100000, NOW() - (RANDOM() * INTERVAL '30 days')),
  ('F6G7H8I9J0', 'E5F6G7H8', 'qpay', 'pending', 155000, NOW() - (RANDOM() * INTERVAL '30 days')),
  ('K1L2M3N4O5', 'J1K2L3M4', 'cash', 'success', 120000, NOW() - (RANDOM() * INTERVAL '30 days')),
  ('P6Q7R8S9T0', 'N5P6Q7R8', 'transfer', 'success', 145000, NOW() - (RANDOM() * INTERVAL '30 days')),
  ('U1V2W3X4Y5', 'S1T2U3V4', 'cash', 'failed', 85000, NOW() - (RANDOM() * INTERVAL '30 days')),
  ('Z6A7B8C9D0', 'W5X6Y7Z8', 'qpay', 'success', 112000, NOW() - (RANDOM() * INTERVAL '30 days')),
  ('E1F2G3H4I5', 'A9B8C7D6', 'transfer', 'pending', 178000, NOW() - (RANDOM() * INTERVAL '30 days')),
  ('J6K7L8M9N0', 'E1F2G3H4', 'cash', 'success', 93000, NOW() - (RANDOM() * INTERVAL '30 days')),
  ('O1P2Q3R4S5', 'I5J6K7L8', 'qpay', 'success', 234000, NOW() - (RANDOM() * INTERVAL '30 days')),
  ('T6U7V8W9X0', 'M9N8O7P6', 'transfer', 'pending', 156000, NOW() - (RANDOM() * INTERVAL '30 days'))
) AS v(payment_number, order_number, provider, status, amount, created_at)
JOIN order_lookup ol ON v.order_number = ol.order_number;

-- Cleanup temporary lookup tables
DROP TABLE IF EXISTS brand_lookup;
DROP TABLE IF EXISTS category_lookup;
DROP TABLE IF EXISTS product_lookup;
DROP TABLE IF EXISTS order_lookup;
`;
  
  // Write to file
  await Bun.write("seed.sql", sql);
  
  console.log(`\n✅ Generated seed.sql successfully!`);
  console.log(`   - Brands: ${brandMap.size}`);
  console.log(`   - Categories: ${categories.size}`);
  console.log(`   - Products: ${productsData.length}`);
  console.log(`   - Product Images: ${imageValues.length}`);
}

main().catch(console.error);

