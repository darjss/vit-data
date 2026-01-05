# Brand Logo Audit Task - Agent Prompt

## Task Overview
You need to audit ALL brand logos in `brand-logos.json` and fix any that are:
1. **Favicons** (small icons, typically 16x16, 32x32, 96x96, or .ico files)
2. **Product images** (images of products instead of brand logos)
3. **Banner images** (marketing banners instead of logos)
4. **Low quality** (too small, pixelated, or compressed)
5. **Test/dummy images** (placeholder or test images)
6. **Base64 encoded data** (should be replaced with proper URLs)

## What Has Already Been Done
The following 20 brands have been audited and fixed:
- Better Body Foods, Carlson, Zhou, Enfamil, Nordic Naturals, Mary Ruth's, NutriVein, Naturewise, Lovebug, RENUE BY SCIENCE, Maaci, Bioteque Lab, Doctor's Recipes, CODEAGE, FURTHER FOOD, Nutriflair, Immortal Herbs, Zemvelo, BiOptimizers, CARLYLE

## What Needs To Be Done
Audit the remaining **45 brands** in `brand-logos.json` and fix any problematic logos.

## File Location
`/home/darjs/dev/scrape/brand-logos.json`

## Criteria for Fixing Logos

### Replace if the logo URL contains:
- `favicon` or `.ico` extension
- `apple-touch-icon`
- Product names in the filename (e.g., "Boost.jpg", "Collagen", product codes)
- "banner" in the filename
- "test" in the filename
- Base64 data (`data:image/...`)
- Very small dimensions in URL parameters (width/height < 200)
- Generic image services (e.g., Amazon product images for non-Amazon brands)

### How to Fix:
1. Navigate to the brand's logo in the file if its not a logo or broken or something replace by following the following steps to replace it if not just keep tje, be 
1. Navigate to the brand's official website
2. Find the official logo in the header/navigation (usually in `<a href="/">` or `<header>`)
3. Extract the logo URL
4. If the URL has size parameters, increase them (e.g., change `width=300` to `width=1200`)
5. Update the JSON file with the new logo URL

## Special Cases to Note
- **Sveikata**: Currently points to `esveikata.lt` which is a Lithuanian health portal, not a supplement brand. May need verification.
- **Sambugra**: Logo is `null` - needs investigation
- **NOW / NOW Foods**: These appear to be duplicates - verify if they're the same brand

## Expected Output
1. Update `brand-logos.json` with corrected logo URLs
2. Update `audit-checklist.md` marking which brands were audited
3. Provide a summary of:
   - Brands fixed
   - Brands that couldn't be fixed (with reasons)
   - Any issues found

## Tools Available
- Browser automation (navigate to websites, extract logos)
- File editing tools
- Web search (if needed to find correct brand websites)

## Example Fix
**Before:**
```json
{
  "brand": "Example Brand",
  "logo": "https://example.com/favicon.ico"
}
```

**After:**
```json
{
  "brand": "Example Brand",
  "logo": "https://example.com/cdn/shop/files/logo.png?v=1234567890&width=1200"
}
```

## Important Notes
- Always use HTTPS URLs when possible
- Prefer SVG logos over PNG when available
- Increase width/height parameters to get higher quality images
- Verify the logo is actually the brand logo, not a product image
- If a brand website doesn't exist or can't be found, note it in your summary

## Start Here
1. Read `/home/darjs/dev/scrape/brand-logos.json`
2. Read `/home/darjs/dev/scrape/audit-checklist.md` to see what's been done
3. Systematically go through each remaining brand
4. Use browser automation to visit each brand's website
5. Extract and update logos as needed

Good luck! 🚀

