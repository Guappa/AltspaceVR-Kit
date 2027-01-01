export const BUILD_TEXT = {
  readable: (file: string, size: string, threshold: string): string =>
    `Built ${file} readable: ${size}, under the ${threshold} minify threshold, so a player log's errors name the lines as written.`,
  minified: (file: string, size: string, readableSize: string, threshold: string, map: string): string =>
    `Built ${file} minified: ${size}, as the readable build came to ${readableSize}, over the ${threshold} minify threshold. Map a player log's line and column back to the source with ${map}, or raise minifyAboveBytes in build.mjs to keep it readable.`,
  verified: (file: string): string => `Verify: ${file} matches what its source builds.`,
  verifyMissing: (file: string): string =>
    `Verify: there is no page bundle at ${file} to compare with its source. Build the page (npm run build in page/), commit the bundle, then verify again.`,
  verifyDiffers: (file: string): string =>
    `Verify: ${file} differs from what its source builds with the same build stamp, so an upload would ship code the source no longer holds. Run npm run build in page/, commit the bundle, then upload.`,
  noScript: (file: string): string =>
    `Build: esbuild produced no script for ${file}. Give buildPage an outfile (or --out) that names a .js file.`,
};
