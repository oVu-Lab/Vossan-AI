import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PUBLIC_MARKETING_ROUTES, canonicalPublicUrl } from '../src/presentation/seo/publicRoutes.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const urls = PUBLIC_MARKETING_ROUTES.map((route) => `  <url><loc>${canonicalPublicUrl(route)}</loc></url>`).join('\n');
const sitemap = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
fs.writeFileSync(path.join(root, 'public/sitemap.xml'), sitemap);
console.log(`Generated sitemap.xml with ${PUBLIC_MARKETING_ROUTES.length} public routes`);
