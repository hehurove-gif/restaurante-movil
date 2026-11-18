import { readFileSync } from 'node:fs';
import { menuSchema } from '../src/menuSchema';

const raw = JSON.parse(readFileSync('content/menu.json', 'utf8'));
const result = menuSchema.safeParse(raw);
if (!result.success) {
  console.error('\n✗ El menú no es válido:\n');
  for (const i of result.error.issues) console.error(`  - ${i.path.join('.')}: ${i.message}`);
  process.exit(1);
}
const n = result.data.categories.reduce((s, c) => s + c.items.length, 0);
console.log(`✓ Menú válido (${result.data.categories.length} categorías, ${n} platillos)`);
