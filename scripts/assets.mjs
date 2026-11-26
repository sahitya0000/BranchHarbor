import sharp from 'sharp';

await sharp('media/icon-source.svg').resize(256, 256).png().toFile('media/icon.png');
const metadata = await sharp('media/icon.png').metadata();
if (metadata.width !== 256 || metadata.height !== 256 || metadata.format !== 'png') {
  throw new Error('Marketplace icon must be a 256 x 256 PNG.');
}
console.log('Generated and validated media/icon.png (256 x 256).');