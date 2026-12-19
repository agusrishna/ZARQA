const assert=require('node:assert/strict')
const {writeFileSync}=require('node:fs')
const {resolve}=require('node:path')

async function request(origin,route){
 const start=performance.now()
 const response=await fetch(origin+route,{signal:AbortSignal.timeout(10000),redirect:'error'})
 const body=await response.text()
 assert.equal(response.status,200)
 assert.match(body,/id="catalog-data"/)
 return {body,elapsedMs:performance.now()-start}
}

async function round(origin,routes,concurrency,count){
 const latencies=[]
 const errors=[]
 let index=0
 const start=performance.now()
 await Promise.all(Array.from({length:concurrency},async()=>{
   for(let job=index++;job<count;job=index++){
     const route=routes[job%routes.length]
     try{
       latencies.push((await request(origin,route)).elapsedMs)
     }catch(error){
       errors.push({route,message:error.message})
     }
   }
 }))
 latencies.sort((a,b)=>a-b)
 const p=percent=>latencies.length
   ?Math.round(latencies[Math.ceil(latencies.length*percent/100)-1])
   :null
 return {concurrency,requests:count,success:latencies.length,errors,
   p50Ms:p(50),p95Ms:p(95),requestsPerSecond:Math.round(count*1000/(performance.now()-start))}
}

module.exports=async function catalogLoad(origin){
 assert.equal(origin,'http://127.0.0.1:3100')
 assert.equal(process.env.GCLOUD_PROJECT,'demo-zarqa')
 assert.equal(process.env.FIRESTORE_EMULATOR_HOST,'127.0.0.1:8080')
 const sample=(await request(origin,'/')).body
 const product=sample.match(/href="(\/product\/[A-Za-z0-9_-]+)"/)?.[1]
 assert.ok(product,'The demo seed must include a public product')
 const routes=['/','/kategori','/search?q=kaos',product]
 await Promise.all(routes.map(route=>request(origin,route)))
 const rounds=[]
 for(const concurrency of [8,24]){
   rounds.push(await round(origin,routes,concurrency,96))
 }
 const report={environment:'Local Windows, Firebase Emulator, Axum release, warmed read-only SSR routes',
   routes,rounds}
 writeFileSync(resolve(__dirname,'../.rust-local/e2e/catalog-load.json'),JSON.stringify(report,null,2)+'\n')
 for(const result of rounds)assert.equal(result.errors.length,0,JSON.stringify(result.errors))
 console.log('Catalog and product SSR load test OK')
}
