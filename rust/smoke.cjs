// Run only inside a fresh emulators:exec environment.
const assert=require('node:assert/strict')
const {spawn}=require('node:child_process')
const {chromium}=require('playwright-core')
async function test(){
 for(const k of ['FIRESTORE_EMULATOR_HOST','FIREBASE_AUTH_EMULATOR_HOST'])assert.match(process.env[k]||'',/^(localhost|127\.0\.0\.1):/)
 const path=require('node:path')
 const demo=process.env.ZARQA_MOCK_FUNCTIONS==='yes'
 const release=demo && process.env.ZARQA_RELEASE_BUILD==='yes'
 const server=spawn(path.resolve(__dirname,release?'target/release/zarqa.exe':'target/debug/zarqa.exe'),[],{cwd:demo?path.resolve(__dirname,'../.rust-local/e2e'):__dirname,stdio:['ignore','pipe','inherit']})
 let browser,page
 try{
 await new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>reject(Error('Axum startup timed out')),20000)
   server.on('error',reject)
   server.once('exit',code=>{clearTimeout(timer);reject(Error('Axum exited '+code))})
   server.stdout.on('data',buf=>{if(buf.toString().includes('ZARQA http')){clearTimeout(timer);resolve()}})
 })
 browser=await chromium.launch({channel:'chrome'})
 page=await browser.newPage({viewport:{width:390,height:844}})
 page.setDefaultTimeout(30000)
 page.on('pageerror',e=>console.error(e.message))
 const origin='http://127.0.0.1:3100'
 await page.route('**/*',route=>['127.0.0.1','localhost'].includes(new URL(route.request().url()).hostname)?route.continue():route.abort())
 await page.goto(origin+'/login')
 await page.fill('[name=email]','customer@zarqa.test')
 await page.fill('[name=password]','password123')
 await page.click('main button')
 await page.waitForSelector('.card')
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),390)
 console.log('Login, mobile width, catalog OK')
 if(demo)await require('../scripts/phase2.cjs')(page,browser)
 if(demo)await require('../scripts/phase3.cjs')(page,browser)
 else{await page.locator('.card').first().click();await page.locator('.sizes button:not(:disabled)').first().click()}
 await page.click('[value=add]')
 await page.waitForURL('**/cart')
 await page.waitForSelector('[name=qty]')
 if(demo){
   await page.screenshot({path:path.resolve(__dirname,'../.rust-local/e2e/cart.png')})
   await page.locator('[name=qty]').fill('2')
   await Promise.all([page.waitForEvent('load'),page.click('[value=quantity]')])
   assert.equal(await page.locator('[name=qty]').inputValue(),'2')
 }
 console.log('Variant and cart OK')
 if(!demo)return
 await require('../scripts/addresses.cjs').first(page)
 await page.waitForSelector('[name=rate]')
 await page.screenshot({path:path.resolve(__dirname,'../.rust-local/e2e/checkout.png')})
 console.log('Shipping quote OK')
 const checkoutStart=performance.now()
 await page.click('[value=pay]')
 await page.waitForURL('**/orders/*')
 await page.waitForSelector('.order-timeline [aria-current=step]')
 assert.equal(await page.locator('.order-timeline [aria-current=step]').innerText(),'Belum bayar')
 const checkoutMs=performance.now()-checkoutStart
 console.log('Mock order OK')
 await require('../scripts/phase1-checkout.cjs')(page,browser)
 if(release){
   await require('../scripts/release-metrics.cjs')(browser,origin,checkoutMs)
   await require('../scripts/catalog-load.cjs')(origin)
 }
 }catch(e){if(page)console.error((await page.locator('body').innerText()).slice(0,300));throw e}
 finally{await browser?.close();server.kill()}
}
test().catch(e=>{console.error(e.stack);process.exitCode=1})
