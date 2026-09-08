import fs from 'fs';
import path from 'path';
import sharp from 'sharp';

const publicDir = './public';

const imagesToConvert = [
  'hero-page-1_v4.png',
  'hero-page-2_v4.png',
  'hero-page-3_v4.png',
  'hero-page-4_v4.png',
  'hero-page-5_v4.png',
  'hero-page-6_v4.png',
  'hero-page-7_v4.png',
  'category-hair-care.png',
  'category-wellness-care.png',
  'category-face-care.png',
  'category-baby-care.png',
  'roots-logo.png'
];

async function convertImages() {
  for (const file of imagesToConvert) {
    const inputPath = path.join(publicDir, file);
    const outputPath = path.join(publicDir, file.replace('.png', '.webp'));
    
    if (fs.existsSync(inputPath)) {
      console.log(`Converting ${file}...`);
      await sharp(inputPath)
        .webp({ quality: 80 })
        .toFile(outputPath);
      console.log(`Successfully converted to ${path.basename(outputPath)}`);
      
      const oldSize = fs.statSync(inputPath).size;
      const newSize = fs.statSync(outputPath).size;
      console.log(`Size reduced from ${(oldSize / 1024 / 1024).toFixed(2)} MB to ${(newSize / 1024 / 1024).toFixed(2)} MB`);
    } else {
      console.log(`File not found: ${file}`);
    }
  }
}

convertImages().catch(console.error);
