const assert=require('node:assert/strict')
const {writeFileSync}=require('node:fs')
const {resolve}=require('node:path')
const {get}=require('node:http')
const {gunzipSync}=require('node:zlib')

function fetchBytes(url,encoding){
 return new Promise((resolve,reject)=>{
   const request=get(url,{headers:{'accept-encoding':encoding}},response=>{
     const chunks=[]
     response.on('data',chunk=>chunks.push(chunk))
     response.on('error',reject)
     response.on('end',()=>resolve({headers:response.headers,status:response.statusCode,bytes:Buffer.concat(chunks)}))
   })
   request.on('error',reject)
   request.setTimeout(10000,()=>request.destroy(new Error('Asset request timed out')))
 })
}

module.exports=async function releaseMetrics(browser,origin,checkoutMs){
 const assets={}
 for(const file of ['zarqa_bg.wasm','zarqa.js','sdk.js']){
   const [plain,compressed]=await Promise.all([
     fetchBytes(origin+'/pkg/'+file,'identity'),
     fetchBytes(origin+'/pkg/'+file,'gzip')
   ])
   assert.equal(plain.status,200)
   assert.equal(compressed.status,200)
   assert.equal(plain.headers['content-encoding'],undefined)
   assert.equal(compressed.headers['content-encoding'],'gzip')
   for(const response of [plain,compressed])assert.match(response.headers.vary,/accept-encoding/i)
   assert.deepEqual(gunzipSync(compressed.bytes),plain.bytes)
   assert.ok(compressed.bytes.length<plain.bytes.length)
   assets[file]={rawBytes:plain.bytes.length,gzipBytes:compressed.bytes.length}
 }
 const catalog=[]
 for(let i=0;i<3;i++){
   const page=await browser.newPage({viewport:{width:390,height:844}})
   try{
     await page.route('**/*',route=>['127.0.0.1','localhost'].includes(new URL(route.request().url()).hostname)
       ?route.continue():route.abort())
     await page.goto(origin+'/')
     await page.waitForSelector('html[data-hydrated=yes]')
     catalog.push(await page.evaluate(()=>({
       ttfbMs:Math.round(performance.getEntriesByType('navigation')[0].responseStart),
       hydratedMs:Math.round(performance.now())
     })))
   }finally{await page.close()}
 }
 const report={environment:'Local Windows, Chrome, Firebase Emulator, release build',
   assets,catalog,simulatedCheckoutPayToOrderMs:Math.round(checkoutMs)}
 const output=resolve(__dirname,'../.rust-local/e2e/release-metrics.json')
 writeFileSync(output,JSON.stringify(report,null,2)+'\n')
 console.log('Release asset encoding, browser hydration and local measurements OK')
}
