/**
 * Seeds the Firebase Emulator Suite with test accounts (one per role) and a
 * sample product catalog. Run with `npm run seed` while emulators are running.
 * Never run this against a real Firebase project.
 */
process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080';
process.env.FIREBASE_AUTH_EMULATOR_HOST ??= '127.0.0.1:9099';

import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';

const PROJECT_ID = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || 'zarqa-erp-system';

initializeApp({ projectId: PROJECT_ID });

const auth = getAuth();
const db = getFirestore();

type SeedUser = { email: string; password: string; displayName: string; role: 'customer' | 'warehouse_manager' | 'owner' };

const SEED_USERS: SeedUser[] = [
  { email: 'customer@zarqa.test', password: 'password123', displayName: 'Budi Customer', role: 'customer' },
  { email: 'gudang@zarqa.test', password: 'password123', displayName: 'Warehouse Manager', role: 'warehouse_manager' },
  { email: 'owner@zarqa.test', password: 'password123', displayName: 'Owner Zarqa', role: 'owner' },
];

const SAMPLE_PRODUCTS = [
  { name: 'Kemeja Flanel Premium', category: 'Kemeja', price: 149000, hpp: 67000, weight: 350, colors: ['Hitam', 'Merah'], sizes: ['S', 'M', 'L', 'XL'] },
  { name: 'Kaos Polos Combed 30s', category: 'Kaos', price: 65000, hpp: 22000, weight: 180, colors: ['Putih', 'Hitam', 'Navy'], sizes: ['S', 'M', 'L', 'XL'] },
  { name: 'Celana Chino Slimfit', category: 'Celana', price: 189000, hpp: 85000, weight: 400, colors: ['Khaki', 'Hitam'], sizes: ['29', '30', '31', '32', '33'] },
  { name: 'Jaket Bomber Denim', category: 'Jaket', price: 259000, hpp: 120000, weight: 600, colors: ['Biru'], sizes: ['M', 'L', 'XL'] },
  { name: 'Hoodie Oversize Fleece', category: 'Hoodie', price: 179000, hpp: 78000, weight: 500, colors: ['Abu', 'Hitam'], sizes: ['M', 'L', 'XL'] },
  { name: 'Kemeja Batik Modern', category: 'Kemeja', price: 199000, hpp: 90000, weight: 350, colors: ['Coklat', 'Navy'], sizes: ['S', 'M', 'L', 'XL'] },
  { name: 'Celana Jogger Training', category: 'Celana', price: 129000, hpp: 55000, weight: 320, colors: ['Hitam', 'Abu'], sizes: ['M', 'L', 'XL'] },
  { name: 'Polo Shirt Pique', category: 'Kaos', price: 99000, hpp: 42000, weight: 220, colors: ['Putih', 'Navy', 'Merah'], sizes: ['S', 'M', 'L', 'XL'] },
  { name: 'Sweater Rajut Katun', category: 'Sweater', price: 159000, hpp: 70000, weight: 380, colors: ['Krem'], sizes: ['M', 'L'] },
  { name: 'Jaket Parasut Waterproof', category: 'Jaket', price: 219000, hpp: 98000, weight: 450, colors: ['Hitam', 'Navy'], sizes: ['M', 'L', 'XL'] },
];

function slugify(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
}

function skuFor(name: string, color: string, size: string): string {
  const prefix = name.split(' ').map((w) => w[0]).join('').toUpperCase().slice(0, 3);
  return `${prefix}-${color.slice(0, 3).toUpperCase()}-${size}`;
}

async function seedUsers() {
  for (const u of SEED_USERS) {
    let uid: string;
    try {
      const existing = await auth.getUserByEmail(u.email);
      uid = existing.uid;
    } catch {
      const created = await auth.createUser({ email: u.email, password: u.password, displayName: u.displayName });
      uid = created.uid;
    }
    await auth.setCustomUserClaims(uid, { zarqa_role: u.role });
    await db.collection('users').doc(uid).set({
      uid,
      email: u.email,
      displayName: u.displayName,
      role: u.role,
      addresses: [],
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    console.log(`Seeded user ${u.email} (${u.role}) -> ${uid}`);
  }
}

async function seedProducts() {
  const batch = db.batch();

  for (const p of SAMPLE_PRODUCTS) {
    const ref = db.collection('products').doc();
    const variants = p.colors.flatMap((color) =>
      p.sizes.map((size) => ({
        sku: skuFor(p.name, color, size),
        size,
        color,
        stock: 150,
        reserved: 0,
      }))
    );

    batch.set(ref, {
      id: ref.id,
      name: p.name,
      slug: slugify(p.name),
      description: `${p.name} — bahan premium, nyaman dipakai harian.`,
      category: p.category,
      price: p.price,
      weight_grams: p.weight,
      variants,
      images: [`https://picsum.photos/seed/${slugify(p.name)}/600/800`],
      isActive: true,
      soldCount: 0,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    batch.set(ref.collection('costs').doc('current'), {
      base_hpp: p.hpp,
      updatedAt: FieldValue.serverTimestamp(),
      updatedBy: 'seed-script',
    });
  }

  await batch.commit();
  console.log(`Seeded ${SAMPLE_PRODUCTS.length} products.`);
}

async function main() {
  await seedUsers();
  await seedProducts();
  console.log('Seed complete.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
