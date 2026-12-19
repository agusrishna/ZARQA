const assert = require('node:assert/strict')
const {randomUUID} = require('node:crypto')
const {writeFileSync} = require('node:fs')
const {resolve} = require('node:path')
const {FieldValue} = require('firebase-admin/firestore')

const origin = 'http://127.0.0.1:5001/demo-zarqa/us-central1/'
const stages = ['validate_input','order_lookup','catalog_and_package','courier_quote',
  'firestore_transaction','payment_payload','payment_provider','payment_token_write']

function percentile(values,p) {
  const sorted=[...values].sort((a,b)=>a-b)
  return Math.round(sorted[Math.ceil(sorted.length*p)-1]*100)/100
}

module.exports = async function checkoutMetrics(db) {
  assert.equal(process.env.GCLOUD_PROJECT,'demo-zarqa')
  assert.equal(process.env.FIRESTORE_EMULATOR_HOST,'127.0.0.1:8080')
  const authenticated=await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-key',{
    method:'POST',headers:{'content-type':'application/json'},
    body:JSON.stringify({email:'customer@zarqa.test',password:'password123',returnSecureToken:true})
  })
  assert.equal(authenticated.status,200)
  const {idToken}=await authenticated.json()
  const batch=db.batch()
  const fixtures=Array.from({length:13},(_,i)=>Array.from({length:4},(_,j)=>db.collection('products').doc(`TIMING-${i}-${j}`)))
  for(const ref of fixtures.flat())batch.set(ref,{
    isActive:true, name:'Produk uji waktu checkout',category:'Uji Waktu',price:60000,
    weight_grams:200,createdAt:FieldValue.serverTimestamp(),
    variants:[{sku:'A',size:'M',color:'Hitam',stock:2,reserved:0}]
  })
  await batch.commit()
  async function checkout(refs) {
    const start=performance.now()
    const response=await fetch(origin+'checkout_payment',{
      method:'POST', headers:{'content-type':'application/json',authorization:'Bearer '+idToken},
      body:JSON.stringify({data:{
        requestId:randomUUID(),items:refs.map(ref=>({productId:ref.id,sku:'A',quantity:1})),
        expectedTotal:255000,destination_district_id:'LOCAL-12345-uji',
        shipping:{customer_name:'Pembeli Demo',phone:'081234567890',
          address:{district_id:'LOCAL-12345-uji',detail:'Alamat demo'}},
        courier:{courier_code:'jne',courier_service_code:'reg',price:15000}
      }}),
      signal:AbortSignal.timeout(30000)
    })
    const payload=await response.json()
    assert.equal(response.status,200,JSON.stringify(payload.error))
    assert.match(payload.result.snap_token,/^MOCK-/)
    const timing=payload.result._timing
    for(const stage of stages)assert.ok(Number.isFinite(timing?.[stage]?.wallMs)
      && Number.isFinite(timing[stage].threadCpuMs),stage)
    return {clientMs:performance.now()-start,timing}
  }

  await checkout(fixtures[0])
  const rounds=[]
  for(const [first,concurrency] of [[1,1],[7,3]]){
    const results=[]
    for(let i=first;i<first+6;i+=concurrency){
      results.push(...await Promise.all(fixtures.slice(i,i+concurrency).map(checkout)))
    }
    const timing=Object.fromEntries(stages.map(stage=>[stage,{
      wallP50Ms:percentile(results.map(x=>x.timing[stage].wallMs),0.5),
      wallP95Ms:percentile(results.map(x=>x.timing[stage].wallMs),0.95),
      threadCpuP50Ms:percentile(results.map(x=>x.timing[stage].threadCpuMs),0.5),
    }]))
    rounds.push({concurrency,samples:results.length,clientP50Ms:percentile(results.map(x=>x.clientMs),0.5),
      clientP95Ms:percentile(results.map(x=>x.clientMs),0.95),timing})
  }
  const output=resolve(__dirname,'../.rust-local/e2e/checkout-metrics.json')
  writeFileSync(output,JSON.stringify({environment:'Firebase Emulator with simulated providers, four distinct product documents per checkout',rounds},null,2)+'\n')
  console.log('Checkout timings per stage, with serial and concurrent simulated purchases OK')
}
