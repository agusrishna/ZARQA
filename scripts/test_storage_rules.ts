/** Storage rules checks for chat photos. Run inside the Storage emulator: npm run test:storage-rules */
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { readFileSync } from 'fs';

async function main() {
  const env = await initializeTestEnvironment({
    projectId: 'zarqa-rules-test',
    storage: { rules: readFileSync('storage.rules', 'utf8'), host: '127.0.0.1', port: 9199 },
  });
  await env.clearStorage();
  const as = (uid: string, claims = {}) => env.authenticatedContext(uid, claims).storage();
  const buyer = as('buyer');
  const other = as('other');
  const support = as('support', { zarqa_roles: ['customer_support'] });
  const warehouse = as('warehouse', { zarqa_role: 'warehouse_manager' });
  const otherApp = as('other-app', { role: 'owner' });
  const path = (id: string, uid = 'buyer') => `chat_photos/${uid}/o1/${id.padEnd(20, 'x')}.jpg`;
  const put = (storage: typeof buyer, target: string, bytes = 10, contentType = 'image/jpeg') =>
    storage.ref(target).put(new Uint8Array(bytes), { contentType }).then(() => undefined);

  let failures = 0;
  const check = async (name: string, result: Promise<unknown>) => {
    const ok = await result.then(() => true, () => false);
    console.log(`${ok ? 'PASS' : 'FAIL'} — ${name}`);
    if (!ok) failures++;
  };

  await check('buyer CAN store an own chat photo', assertSucceeds(put(buyer, path('a'))));
  await check('support CAN store a photo for the buyer', assertSucceeds(put(support, path('b'))));
  await check('buyer CAN open a photo from support', assertSucceeds(buyer.ref(path('b')).getDownloadURL()));
  await check('support CAN open a buyer photo', assertSucceeds(support.ref(path('a')).getDownloadURL()));
  await check('another buyer CANNOT open it', assertFails(other.ref(path('a')).getDownloadURL()));
  await check('signed-out visitors CANNOT open it', assertFails(env.unauthenticatedContext().storage().ref(path('a')).getDownloadURL()));
  await check('warehouse CANNOT open it', assertFails(warehouse.ref(path('a')).getDownloadURL()));
  await check('an owner of another app CANNOT open it', assertFails(otherApp.ref(path('a')).getDownloadURL()));
  await check('another buyer CANNOT store in this folder', assertFails(put(other, path('c'))));
  await check('nobody CAN replace a photo', assertFails(put(buyer, path('a'), 20)));
  await check('nobody CAN delete a photo', assertFails(support.ref(path('a')).delete()));
  await check('nobody CAN list photos', assertFails(buyer.ref('chat_photos/buyer/o1').listAll()));
  await check('photo CANNOT exceed 2 MB', assertFails(put(buyer, path('d'), 2 * 1024 * 1024)));
  await check('photo MUST be a JPEG with a message id name', Promise.all([
    assertFails(put(buyer, path('e'), 10, 'image/svg+xml')),
    assertFails(put(buyer, 'chat_photos/buyer/o1/short.jpg')),
  ]));
  await check('buyers CANNOT upload product images', assertFails(put(buyer, 'products/p1/a.jpg')));

  const evidence = `return_photos/buyer/o1/${'r'.repeat(20)}.jpg`;
  await check('buyer CAN store return evidence', assertSucceeds(put(buyer, evidence)));
  await check('warehouse CAN open return evidence', assertSucceeds(warehouse.ref(evidence).getDownloadURL()));
  await check('another buyer and support CANNOT open return evidence', Promise.all([
    assertFails(other.ref(evidence).getDownloadURL()), assertFails(support.ref(evidence).getDownloadURL())]));
  await check('nobody CAN replace or plant return evidence', Promise.all([
    assertFails(put(buyer, evidence, 20)), assertFails(put(other, `return_photos/buyer/o1/${'s'.repeat(20)}.jpg`))]));

  await env.cleanup();
  if (failures > 0) {
    console.error(`${failures} storage rule check(s) failed.`);
    process.exit(1);
  }
  console.log('All Storage rules checks passed.');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
