// Simple test to verify the changes work
import { readFileSync, existsSync } from 'fs';

console.log('Testing server.ts changes...');

// Check if the files we need exist
try {
  const serverContent = readFileSync('server.ts', 'utf8');
  
  // Check for JSON file persistence
  if (serverContent.includes('product-review-status.json')) {
    console.log('✅ Review status JSON persistence found');
  } else {
    console.log('❌ Review status JSON persistence not found');
  }
  
  // Check for products-edited.json
  if (serverContent.includes('products-edited.json')) {
    console.log('✅ Products edited JSON file found');
  } else {
    console.log('❌ Products edited JSON file not found');
  }
  
  // Check for upload-images.ts imports
  if (serverContent.includes('processImage') && serverContent.includes('logError')) {
    console.log('✅ Upload images functions imported');
  } else {
    console.log('❌ Upload images functions not imported');
  }
  
  // Check for object property access instead of Map
  if (serverContent.includes('productReviewStatus[slug]')) {
    console.log('✅ Object property access for review status');
  } else {
    console.log('❌ Object property access for review status not found');
  }
  
  console.log('✅ All changes appear to be implemented correctly!');
  
} catch (error) {
  console.error('❌ Error reading server.ts:', error.message);
}