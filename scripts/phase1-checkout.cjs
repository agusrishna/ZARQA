const assert = require('node:assert/strict')
const path = require('node:path')
const {fork,execFileSync} = require('node:child_process')
const {once} = require('node:events')
const {setTimeout:delay} = require('node:timers/promises')
const {initializeApp,deleteApp} = require('firebase-admin/app')
const {getFirestore,Timestamp} = require('firebase-admin/firestore')
const origin='http://127.0.0.1:3100'

async function notify(db, id, status) {
  const order=db.doc('orders/'+id)
  const before=(await order.get()).data()
  assert.equal(before.payment.status,'pending')
  assert.equal(before.payment.snap_token,'MOCK-SNAP-'+id)
  const {productId,sku,quantity,weight_grams}=before.items[0]
  assert.ok(Number.isInteger(weight_grams) && weight_grams>0)
  const ref=db.doc('products/'+productId)
  const variant=async()=> (await ref.get()).get('variants').find(v=>v.sku===sku)
  const initial=await variant()
  assert.equal(initial.reserved,quantity)
  const {subtotal,shipping_fee,discount=0,total}=before.financials
  assert.equal(total,subtotal+shipping_fee-discount)
  const body=JSON.stringify({order_id:id,transaction_id:crypto.randomUUID(),
    transaction_status:status,gross_amount:total.toFixed(2)})
  for(let i=0;i<2;i++){
    const res=await fetch('http://127.0.0.1:5001/demo-zarqa/us-central1/midtrans_webhook',
      {method:'POST',headers:{'content-type':'application/json'},body})
    assert.equal(res.status,200)
  }
  const paid=status==='settlement'
  const final=await variant()
  assert.equal(final.reserved,0)
  assert.equal(final.stock,initial.stock-(paid?quantity:0))
  assert.equal((await order.get()).get('payment.status'),paid?'paid':status==='deny'?'failed':'expired')
  if(paid){
    for(let i=0;i<60 && !(await order.get()).get('stats_applied');i++)await delay(500)
    assert.equal((await order.get()).get('stats_applied'),true)
    const day=before.createdAt.toDate().toISOString().slice(0,10)
    const stats=(await db.doc('daily_stats/'+day).get()).data()
    assert.equal(stats.orders_count,1)
    assert.equal(stats.gmv,total)
  }
  console.log('Verified',status,'including replay, stock and amount',total)
  return new URLSearchParams({productId,sku,qty:'1'})
}

async function verifyRoles(id) {
  const post=async(url,data,token)=>{
    const headers={'content-type':'application/json'}
    if(token)headers.authorization='Bearer '+token
    return fetch(url,{method:'POST',headers,body:JSON.stringify(data)})
  }
  const endpoint='http://127.0.0.1:5001/demo-zarqa/us-central1/'
  const pickup={data:{orderIds:[id]}}
  assert.equal((await post(endpoint+'biteship_request_pickup',pickup)).status,401)
  const reconcile={data:{orderId:id}}
  assert.equal((await post(endpoint+'biteship_reconcile_shipment',reconcile)).status,401)
  const label={data:{orderId:id,paperSize:'10x15cm'}}
  assert.equal((await post(endpoint+'biteship_shipping_label',label)).status,401)
  const bulkLabel={data:{action:'start',orderIds:[id,'missing-order'],paperSize:'a4'}}
  assert.equal((await post(endpoint+'biteship_bulk_labels',bulkLabel)).status,401)
  for(const account of ['customer','gudang','owner']){
    const login=await post('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-key',
      {email:account+'@zarqa.test',password:'password123',returnSecureToken:true})
    assert.equal(login.status,200)
    const {idToken}=await login.json()
    const result=await post(endpoint+'biteship_request_pickup',pickup,idToken)
    if(account==='customer')assert.equal(result.status,403)
    else {
      assert.equal(result.status,200)
      assert.deepEqual((await result.json()).result.results,[])
    }
    const refresh=await post(endpoint+'biteship_reconcile_shipment',reconcile,idToken)
    if(account==='customer')assert.equal(refresh.status,403)
    else{
      assert.equal(refresh.status,200)
      assert.equal((await refresh.json()).result.result,'not_linked')
    }
    const labelResult=await post(endpoint+'biteship_shipping_label',label,idToken)
    assert.equal(labelResult.status,account==='customer'?403:400)
    if(account==='customer'){
      assert.equal((await post(endpoint+'biteship_bulk_labels',bulkLabel,idToken)).status,403)
    }
    // Empty payload checks authorization before input validation, without changing roles.
    const role=await post(endpoint+'set_user_role',{data:{}},idToken)
    assert.equal(role.status,account==='owner'?400:403)
  }
  console.log('Callable role checks OK (anonymous, customer, warehouse, owner)')
}

async function nextSizeGuide(owner,db,origin){
  const products=db.collection('products')
  const {docs:[sample]}=await products.where('isActive','==',true).limit(1).get()
  const ref=products.doc('NEXT-SIZE-GUIDE')
  const base={...sample.data()}
  delete base.sizeGuide
  await ref.set({...base,id:ref.id,name:'Produk panduan ukuran',category:'Celana',createdAt:new Date(2026,2,1)})
  const guide='S: lingkar pinggang 70 cm\nM: lingkar pinggang 74 cm'
  const field=()=>owner.getByLabel('Panduan ukuran')
  const storeGuide=async()=>{
    await owner.goto(origin+'/product/'+ref.id)
    await owner.getByText('Panduan ukuran',{exact:true}).click()
    return owner.locator('details').filter({hasText:'Panduan ukuran'}).locator('p').innerText()
  }
  try{
    assert.match(await storeGuide(),/^Bentangkan celana yang pas/)
    await owner.goto(origin+'/seller/products/'+ref.id+'/edit')
    await field().fill('  '+guide+'  ')
    await owner.getByRole('button',{name:'Simpan Produk',exact:true}).click()
    await owner.waitForURL(origin+'/seller/products')
    assert.equal((await ref.get()).get('sizeGuide'),guide)
    assert.equal(await storeGuide(),guide)

    await owner.goto(origin+'/seller/products/'+ref.id+'/edit')
    assert.equal(await field().inputValue(),guide)
    await field().fill('')
    await owner.getByRole('button',{name:'Simpan Produk',exact:true}).click()
    await owner.waitForURL(origin+'/seller/products')
    assert.equal((await ref.get()).get('sizeGuide'),undefined)
    assert.match(await storeGuide(),/^Bentangkan celana yang pas/)
    console.log('Next staff size guide edit, store display and measuring fallback OK')
  }finally{
    await ref.collection('costs').doc('current').delete()
    await ref.delete()
  }
}

async function nextRelatedProducts(page,db,origin){
  const products=db.collection('products')
  const {docs:[sample]}=await products.where('isActive','==',true).limit(1).get()
  const base={...sample.data(),images:[],category:'Kategori Produk Serupa'}
  const fixtures=Array.from({length:6},(_,i)=>({
    id:'NEXT-RELATED-'+i,
    data:{...base,name:'Produk terkait '+i,createdAt:new Date(2026,0,i+1)}
  }))
  fixtures.push(
    {id:'NEXT-RELATED-INACTIVE',data:{...base,isActive:false,createdAt:new Date(2026,1,1)}},
    {id:'NEXT-RELATED-OTHER',data:{...base,category:'Kategori lain',createdAt:new Date(2026,1,2)}}
  )
  const seed=db.batch()
  for(const item of fixtures) seed.set(products.doc(item.id),item.data)
  await seed.commit()
  try{
    await page.goto(origin+'/product/NEXT-RELATED-5')
    const heading=page.getByRole('heading',{name:'Produk Serupa',exact:true})
    await heading.waitFor()
    const links=page.locator('section').filter({has:heading}).locator('a[href^="/product/"]')
    assert.deepEqual(await links.evaluateAll(items=>items.map(item=>item.getAttribute('href'))),
      [4,3,2,1].map(i=>'/product/NEXT-RELATED-'+i))
    console.log('Next related products respect limit, category, active state and self exclusion')
  }finally{
    const cleanup=db.batch()
    for(const item of fixtures) cleanup.delete(products.doc(item.id))
    await cleanup.commit()
  }
}

async function nextConcurrentCart(page,db,origin,paidId){
  const {userId,items,...source}=(await db.doc('orders/'+paidId).get()).data()
  const first={...items[0],quantity:1,price_at_purchase:items[0].price_at_purchase-1}
  const product=db.doc('products/'+first.productId)
  const original=(await product.get()).data()
  const newPrice=original.price+1250
  let stockOverridden=false
  const catalog=await db.collection('products').where('isActive','==',true).limit(5).get()
  const other=catalog.docs.find(item=>item.id!==first.productId)
  const {name,price,variants}=other.data()
  const variant=variants[0]
  const second={...first,productId:other.id,name,sku:variant.sku,size:variant.size,color:variant.color,
    image:'',price_at_purchase:price}
  const fixture=db.doc('orders/NEXT-CART-REORDER')
  const cart=db.doc('carts/'+userId)
  const previous=await cart.get()
  const peer=await page.context().newPage()
  let releaseCheckout
  const held=new Promise(resolve=>{releaseCheckout=resolve})
  const checkoutUrl='**/checkout_payment'
  const delayCheckout=async route=>{
    await held
    return route.continue()
  }
  const row=(tab,item)=>tab.getByRole('group',{name:[item.name,item.color,item.size].join(', '),exact:true})
  try{
    await cart.set({items:[],updatedAt:Date.now()})
    await fixture.set({...source,id:fixture.id,userId,status:'completed',items:[first,second]})
    await page.goto(origin+'/orders/'+fixture.id)
    await page.getByRole('button',{name:'Beli Lagi'}).click()
    await page.waitForURL(origin+'/cart')
    const firstRow=row(page,first)
    const secondRow=row(page,second)
    await Promise.all([firstRow.waitFor(),secondRow.waitFor()])
    assert.equal((await cart.get()).get('items').length,2)

    await peer.goto(origin+'/cart')
    const plus=tab=>row(tab,first).getByRole('button',{name:'Tambah jumlah'})
    await Promise.all([plus(page).click(),plus(peer).click()])
    await firstRow.getByText('3',{exact:true}).waitFor()
    await row(peer,first).getByText('3',{exact:true}).waitFor()

    await secondRow.getByRole('checkbox').click()
    await page.getByRole('button',{name:'Checkout (1)',exact:true}).click()
    await page.getByText('Harga di keranjang telah diperbarui untuk pesanan ini.',{exact:true}).waitFor()
    const check=page.getByRole('button',{name:'Cek Ongkir'})
    const pay=page.getByRole('button',{name:'Bayar Sekarang'})
    await check.click()
    await page.locator('input[name=courier]').first().check()

    await product.update({price:newPrice})
    await page.getByText('Alamat atau detail pesanan berubah. Cek ulang ongkir.',{exact:true}).waitFor()
    assert.equal(await pay.isDisabled(),true)
    stockOverridden=true
    await product.update({variants:original.variants.map(item=>item.sku===first.sku
      ? {...item,stock:item.reserved+2} : item)})
    await page.getByText('Stok tersisa 2 unit.',{exact:true}).waitFor()
    assert.equal(await check.isDisabled(),true)
    assert.equal(await pay.isDisabled(),true)
    await product.update({variants:original.variants})
    stockOverridden=false
    await check.click()
    await page.locator('input[name=courier]').first().check()

    await plus(peer).click()
    await page.getByText('Alamat atau detail pesanan berubah. Cek ulang ongkir.',{exact:true}).waitFor()
    assert.equal(await page.locator('input[name=courier]').count(),0)
    assert.equal(await page.getByRole('button',{name:'Bayar Sekarang'}).isDisabled(),true)
    await row(peer,first).getByRole('button',{name:'Kurangi jumlah'}).click()
    await page.getByText(/· x3$/).waitFor()
    await page.getByRole('button',{name:'Cek Ongkir'}).click()
    await page.locator('input[name=courier]').first().check()
    await page.route(checkoutUrl,delayCheckout)
    await Promise.all([page.waitForRequest(checkoutUrl),page.getByRole('button',{name:'Bayar Sekarang'}).click()])
    await plus(peer).click()
    await row(peer,first).getByText('4',{exact:true}).waitFor()
    releaseCheckout()
    await page.waitForURL('**/orders/*')
    const placed=new URL(page.url()).pathname.split('/').pop()
    const purchased=(await db.doc('orders/'+placed).get()).get('items')[0]
    assert.equal(purchased.quantity,3)
    assert.equal(purchased.price_at_purchase,newPrice)
    const saved=(await cart.get()).get('items')
    assert.deepEqual(saved.map(({productId,quantity,selected})=>[productId,quantity,selected]),
      [[first.productId,1,true],[second.productId,1,false]])
    await notify(db,placed,'deny')
    console.log('Next cart atomic reorder, live price and stock, concurrent increments and checkout remainder OK')
  }finally{
    releaseCheckout()
    await page.unroute(checkoutUrl,delayCheckout)
    await peer.close()
    await fixture.delete()
    await product.update(stockOverridden ? {price:original.price,variants:original.variants} : {price:original.price})
    if(previous.exists) await cart.set(previous.data())
    else await cart.delete()
  }
}

async function nextAddressAreaPicker(page,db,origin,paidId){
  const profile=db.doc('users/'+(await db.doc('orders/'+paidId).get()).get('userId'))
  const addresses=(await profile.get()).get('addresses')
  const searches=[]
  const countSearch=route=>{
    if(route.request().method()==='POST')searches.push(route.request().postDataJSON().data.query)
    return route.continue()
  }
  const label='Alamat Wilayah Uji'
  try{
    await page.route('**/search_areas',countSearch)
    await page.goto(origin+'/profile/addresses')
    await page.getByRole('button',{name:'Tambah',exact:true}).click()
    assert.equal(await page.locator('input[placeholder*="district_id"]').count(),0)
    await page.getByPlaceholder('Label (mis. Rumah, Kantor)').fill(label)
    await page.getByPlaceholder('Nama Penerima').fill('Penerima Uji')
    await page.getByPlaceholder('No. Telepon').fill('081200000000')
    await page.getByPlaceholder('Detail alamat (jalan, no. rumah, patokan)').fill('Jalan Uji No. 1')
    await page.getByRole('button',{name:'Simpan Alamat',exact:true}).click()
    await page.getByText('Pilih kecamatan dari daftar agar ongkir bisa dihitung.',{exact:true}).waitFor()

    const search=page.getByRole('combobox',{name:'Cari kecamatan, kota, atau kode pos'})
    await search.pressSequentially('ta',{delay:40})
    await page.getByText('Ketik minimal 3 huruf, atau 5 angka kode pos.',{exact:true}).waitFor()
    await search.pressSequentially('man',{delay:40})
    const option=page.getByRole('option',{name:'Taman, Kota Contoh, Provinsi Contoh. 01234'})
    await option.waitFor()
    // Typing pauses gate the search, so one word costs one provider lookup.
    assert.deepEqual(searches,['taman'])
    await option.getByRole('button').click()
    await page.getByRole('button',{name:'Ganti',exact:true}).waitFor()
    await page.getByRole('button',{name:'Simpan Alamat',exact:true}).click()
    await page.getByText(label,{exact:true}).waitFor()

    const saved=(await profile.get()).get('addresses').find(entry=>entry.label===label)
    assert.deepEqual(
      ['district_id','province','city','district','postalCode'].map(key=>saved[key]),
      ['LOCAL-01234-taman','Provinsi Contoh','Kota Contoh','Taman','01234'])
    console.log('Next address form picks a searched shipping area without typing its ID')
  }finally{
    await page.unroute('**/search_areas',countSearch)
    await profile.update({addresses})
  }
}

async function nextShippingQuote(page,db,origin,query,paidId){
  const order=(await db.doc('orders/'+paidId).get()).data()
  const profile=db.doc('users/'+order.userId)
  const addresses=(await profile.get()).get('addresses')
  const address=addresses.find(entry=>entry.isDefault) ?? addresses[0]
  const alternative={...address,id:'checkout-quote-alternate',label:'Alamat Cadangan Uji',isDefault:false,
    district_id:'LOCAL-QUOTE-ALT'}
  const product=db.doc('products/'+query.get('productId'))
  const originalPrice=(await product.get()).get('price')
  const price=originalPrice-1
  const voucher=db.doc('vouchers/NEXT-CHECKOUT-PERCENT')
  const shippingUrl='**/calculate_shipping'
  let releaseOld
  const holdOld=new Promise(resolve=>{releaseOld=resolve})
  let requests=0
  const simulateQuote=async route=>{
    if(route.request().method()!=='POST')return route.continue()
    const number=++requests
    if(number>2)return route.continue()
    const response=await route.fetch()
    const body=await response.json()
    if(number===1){
      await holdOld
      body.result.couriers=body.result.couriers.slice(0,1)
      body.result.couriers[0].courier_service_name='Layanan dari Alamat Lama'
    }else{
      body.result.couriers[0].price+=777
    }
    return route.fulfill({response,json:body})
  }
  const check=page.getByRole('button',{name:'Cek Ongkir',exact:true})
  const pay=page.getByRole('button',{name:'Bayar Sekarang',exact:true})
  try{
    await profile.update({addresses:[...addresses,alternative]})
    await product.update({price})
    await voucher.set({code:voucher.id,discountType:'percentage',discountValue:33,minSpend:0,
      isActive:true,expiresAt:Date.now()+3600000})
    await page.goto(origin+'/checkout?'+query)
    assert.equal(await pay.isDisabled(),true)
    await page.route(shippingUrl,simulateQuote)
    const firstQuote=page.waitForRequest(request=>request.method()==='POST' && request.url().endsWith('/calculate_shipping'))
    await check.click()
    assert.equal((await firstQuote).postDataJSON().data.destination_district_id,address.district_id)

    await page.getByRole('button',{name:new RegExp(address.recipientName)}).click()
    await page.getByRole('radio',{name:/Alamat Cadangan Uji/}).click()
    await page.getByText('Alamat atau detail pesanan berubah. Cek ulang ongkir.',{exact:true}).waitFor()
    const oldResponse=page.waitForResponse(response=>response.request().method()==='POST' && response.url().endsWith('/calculate_shipping'))
    releaseOld()
    await oldResponse
    assert.equal(await pay.isDisabled(),true)
    const latestQuote=page.waitForRequest(request=>request.method()==='POST' && request.url().endsWith('/calculate_shipping'))
    await check.click()
    assert.equal((await latestQuote).postDataJSON().data.destination_district_id,alternative.district_id)
    await page.locator('input[name=courier]').first().check()
    assert.equal(await page.getByText('Layanan dari Alamat Lama',{exact:false}).count(),0)

    await pay.click()
    await page.getByText('Tarif atau layanan ekspedisi berubah. Cek ulang ongkir.',{exact:true}).waitFor()
    assert.equal(await pay.isDisabled(),true)
    await check.click()
    await page.locator('input[name=courier]').first().check()
    await page.getByRole('button',{name:'Pilih Voucher',exact:true}).click()
    await page.getByRole('button',{name:/NEXT-CHECKOUT-PERCENT/}).click()
    await pay.click()
    await page.waitForURL('**/orders/*')
    const placed=new URL(page.url()).pathname.split('/').pop()
    const saved=(await db.doc('orders/'+placed).get()).data()
    assert.equal(saved.shipping.address.district_id,alternative.district_id)
    assert.equal(saved.financials.discount,Math.floor(price*33/100))
    assert.equal(requests,3)
    console.log('Next checkout discarded obsolete delivery, recovered from rate change and matched voucher rounding')
    return placed
  }finally{
    releaseOld()
    await page.unroute(shippingUrl,simulateQuote)
    await profile.update({addresses})
    await product.update({price:originalPrice})
    await voucher.delete()
  }
}

async function nextCheckout(browser,db,query,paidId,rustPage){
  const web=fork(path.join(__dirname,'phase1-web.cjs'),[],{cwd:path.resolve(__dirname,'../.rust-local/e2e/web')})
  const context=await browser.newContext({viewport:{width:390,height:844}})
  const page=await context.newPage()
  try{
    await Promise.race([once(web,'message',{signal:AbortSignal.timeout(180000)}),once(web,'exit').then(()=>{throw Error('Next failed to start')})])
    await page.context().route('**/*',r=>['127.0.0.1','localhost'].includes(new URL(r.request().url()).hostname)&&!r.request().url().includes('/_next/image')?r.continue():r.abort())
    page.setDefaultTimeout(60000)
    page.on('pageerror',e=>console.error(e.message.slice(0,200)))
    await page.goto('http://127.0.0.1:3101/login')
    await page.fill('input[type=email]','customer@zarqa.test')
    await page.fill('input[type=password]','password123')
    await page.click('form button[type=submit]')
    await page.waitForURL('http://127.0.0.1:3101/')
    await nextRelatedProducts(page,db,'http://127.0.0.1:3101')
    await nextConcurrentCart(page,db,'http://127.0.0.1:3101',paidId)
    const nextOrigin='http://127.0.0.1:3101'
    await nextAddressAreaPicker(page,db,nextOrigin,paidId)
    const unpaidId=await nextShippingQuote(page,db,nextOrigin,query,paidId)
    await page.goto(nextOrigin+'/orders?tab=unpaid')
    await page.getByRole('link',{name:new RegExp(unpaidId)}).waitFor()
    await notify(db,unpaidId,'deny')
    await page.getByRole('link',{name:new RegExp(unpaidId)}).waitFor({state:'detached'})
    console.log('Next checkout and live unpaid order filter OK')

    const statusSource=(await db.doc('orders/'+paidId).get()).data()
    const preparingId='NEXT-PREPARING-DEMO'
    const shippedId='NEXT-SHIPPED-DEMO'
    await Promise.all([
      db.doc('orders/'+preparingId).set({...statusSource,status:'paid',shipping:{...statusSource.shipping,status:'pending'},createdAt:Timestamp.now()}),
      db.doc('orders/'+shippedId).set({...statusSource,status:'shipped',shipping:{...statusSource.shipping,status:'in_transit'},createdAt:Timestamp.now()}),
    ])
    const list=page.getByRole('region',{name:'Daftar pesanan'})
    await page.goto(nextOrigin+'/orders?tab=preparing')
    await list.getByRole('link',{name:new RegExp(preparingId)}).waitFor()
    assert.equal(await list.getByRole('link',{name:new RegExp(shippedId)}).count(),0)
    await page.goto(nextOrigin+'/orders?tab=shipped')
    await list.getByRole('link',{name:new RegExp(shippedId)}).waitFor()
    assert.equal(await list.getByRole('link',{name:new RegExp(preparingId)}).count(),0)
    console.log('Next buyer preparing and shipped tabs separate order states OK')

    await page.goto(nextOrigin+'/orders?tab=completed')
    const completed=page.getByRole('region',{name:'Daftar pesanan'})
    const orderLinks=()=>completed.locator('a[href^="/orders/"]').evaluateAll(links=>links
      .map(link=>new URL(link.href).pathname.split('/').pop()))
    await completed.getByRole('link',{name:/PAGED-23/}).waitFor()
    const first=await orderLinks()
    assert.deepEqual(first,Array.from({length:20},(_,i)=>'PAGED-'+String(23-i).padStart(2,'0')))
    await completed.getByRole('link',{name:'Berikutnya',exact:true}).click()
    await page.waitForURL(url=>url.searchParams.has('after'),{timeout:10000})
    await completed.getByRole('link',{name:/PAGED-00/}).waitFor()
    assert.deepEqual(await orderLinks(),['PAGED-03','PAGED-02','PAGED-01','PAGED-00'])
    await page.reload()
    await completed.getByRole('link',{name:/PAGED-00/}).waitFor()
    assert.deepEqual(await orderLinks(),['PAGED-03','PAGED-02','PAGED-01','PAGED-00'])
    await completed.getByRole('link',{name:'Sebelumnya',exact:true}).click()
    await page.waitForURL(url=>url.searchParams.has('before'),{timeout:10000})
    await completed.getByRole('link',{name:/PAGED-23/}).waitFor()
    assert.deepEqual(await orderLinks(),first)
    await page.goBack()
    await page.waitForURL(url=>url.searchParams.has('after'),{timeout:10000})
    await completed.getByRole('link',{name:/PAGED-00/}).waitFor()
    console.log('Next buyer cursor, timestamp tie, refresh, back button and ownership OK')

    const source=(await db.doc('orders/'+paidId).get()).data()
    const fixture={...source}
    delete fixture.return_request
    const ref=db.doc('orders/NEXT-RETURN-DEMO')
    await ref.set({...fixture,id:ref.id,createdAt:Timestamp.now()})
    await page.goto(nextOrigin+'/seller/returns')
    await page.waitForURL(nextOrigin+'/')
    await page.goto(nextOrigin+'/orders/'+ref.id)
    await page.getByText('Ajukan retur',{exact:true}).click()
    await page.getByLabel('Berubah pikiran').check()
    await page.getByRole('combobox',{name:/^Jumlah retur/}).first().selectOption('1')
    await page.getByLabel('Keterangan').fill('Barang contoh untuk tes lintas klien.')
    await page.getByRole('button',{name:'Kirim pengajuan',exact:true}).click()
    await page.getByText('Retur menunggu peninjauan',{exact:true}).waitFor()

    const owner=await browser.newPage({viewport:{width:390,height:844}})
    try{
      owner.setDefaultTimeout(60000)
      await owner.route('**/*',r=>['127.0.0.1','localhost'].includes(new URL(r.request().url()).hostname)
        && !r.request().url().includes('/_next/image')?r.continue():r.abort())
      await owner.goto(nextOrigin+'/login')
      await owner.fill('input[type=email]','owner@zarqa.test')
      await owner.fill('input[type=password]','password123')
      await owner.click('form button[type=submit]')
      await owner.waitForURL(nextOrigin+'/')
      await nextSizeGuide(owner,db,nextOrigin)
      await owner.goto(nextOrigin+'/seller/returns')
      await owner.getByRole('link',{name:ref.id,exact:true}).click()
      await owner.getByLabel('Keputusan').selectOption('approved')
      await owner.getByLabel('Pesan untuk pembeli').fill('Kirim barang dan masukkan resi.')
      await owner.getByRole('button',{name:'Simpan keputusan',exact:true}).click()
      await page.getByLabel('Kurir pengembalian').fill('Kurir Demo')
      await page.getByLabel('Nomor resi pengembalian').fill('NEXT-RESI-RETUR')
      await page.getByRole('button',{name:'Simpan resi pengembalian',exact:true}).click()
      await owner.getByRole('button',{name:'Catat paket retur diterima',exact:true}).click()
      await owner.getByLabel('Hasil pemeriksaan').selectOption('checked')
      await owner.getByLabel('Pesan hasil untuk pembeli').fill('Barang contoh telah diperiksa.')
      await owner.getByRole('button',{name:'Simpan hasil pemeriksaan',exact:true}).click()
      await page.getByText('Refund sudah dikirim',{exact:true}).waitFor()
      assert.equal((await ref.get()).get('refund.status'),'sent')
      await page.goto(nextOrigin+'/orders')
      await page.getByRole('button',{name:'Retur',exact:true}).click()
      await page.waitForURL('**/orders?tab=returns')
      const returns=page.getByRole('region',{name:'Daftar pesanan'})
      await returns.getByRole('link',{name:/NEXT-RETURN-DEMO/}).waitFor()
      assert.equal(await returns.getByRole('link',{name:/PAGED-23/}).count(),0)
      console.log('Next buyer return filter OK')

      await nextShippingStatus(page,owner,db,nextOrigin,paidId)
      await nextShipmentFollowup(page,owner,db,nextOrigin,paidId)

      await owner.goto(nextOrigin+'/seller/orders/print-awb?ids='+[paidId,'RECOVER-SHIPMENT'].join(','))
      await owner.getByText('2 pesanan siap dicetak. Pratinjau untuk pemeriksaan internal.',{exact:true}).waitFor()
      await owner.getByLabel('Ukuran kertas').selectOption('8x10cm')
      await owner.getByRole('button',{name:'Siapkan PDF resmi gabungan',exact:true}).click()
      await owner.waitForURL(/[?&]job=[0-9a-f]{64}/)
      await owner.getByRole('button',{name:'Cek PDF gabungan',exact:true}).click()
      await owner.getByText('Simulasi PDF gabungan selesai.',{exact:true}).waitFor()
      console.log('Next staff bulk shipping label request and status OK')

      const record=db.doc('payment_reconciliation/NEXT-RECON-TRX')
      await record.set({orderId:paidId,reason:'late_payment',status:'expired',updatedAt:Timestamp.now()})
      try{
        await owner.goto(nextOrigin+'/seller/payments')
        const queue=owner.getByRole('list',{name:'Catatan rekonsiliasi'})
        const entry=queue.getByRole('listitem').filter({hasText:'transaksi NEXT-RECON-TRX'})
        await entry.getByText('Pembayaran masuk setelah pesanan tidak lagi menunggu bayar',{exact:true}).waitFor()
        assert.equal(await entry.getByRole('link',{name:paidId,exact:true}).getAttribute('href'),'/seller/orders/'+paidId)
        console.log('Next owner payment reconciliation queue OK')
      }finally{
        await record.delete()
      }

      await rustPage.goto(origin+'/orders/'+ref.id)
      await rustPage.getByText('Refund sudah dikirim',{exact:true}).waitFor()
      await rustPage.getByText('Barang contoh telah diperiksa.',{exact:true}).waitFor()
      const updated=(await ref.get()).data()
      assert.deepEqual(updated.payment,fixture.payment)
      assert.deepEqual(updated.financials,fixture.financials)
      console.log('Next customer and Seller Center return workflow with Rust read compatibility OK')
    }finally{await owner.close()}

  }catch(err){console.error((await page.locator('body').innerText()).slice(0,380));throw err}
  finally{await context.close();web.kill()}
}

async function pickupRace(db,orderId){
  const login=async account=>{
    const response=await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-key',{
      method:'POST',headers:{'content-type':'application/json'},
      body:JSON.stringify({email:account+'@zarqa.test',password:'password123',returnSecureToken:true})
    })
    assert.equal(response.status,200)
    return (await response.json()).idToken
  }
  const [owner,staff]=await Promise.all([login('owner'),login('gudang')])
  const pickup=async(token,orderIds)=>{
    const response=await fetch('http://127.0.0.1:5001/demo-zarqa/us-central1/biteship_request_pickup',{
      method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+token},
      body:JSON.stringify({data:{orderIds}})
    })
    assert.equal(response.status,200)
    return (await response.json()).result
  }
  const ref=db.doc('orders/'+orderId)
  const results=await Promise.all([pickup(owner,[orderId,orderId]),pickup(staff,[orderId])])
  const [created]=results.flatMap(result=>result.results).filter(result=>result.created)
  assert.equal(results.flatMap(result=>result.results).filter(result=>result.created).length,1)
  assert.equal(created.orderId,orderId)
  const booked=await ref.get()
  assert.equal(booked.get('shipping.pickup_state'),'booked')
  assert.equal(booked.get('shipping.biteship_order_id'),'MOCK-BTS-'+orderId)
  assert.equal(booked.get('shipping.status'),'ready_to_ship')
  const repeated=await pickup(staff,[orderId])
  assert.deepEqual(repeated.results,[{...created,created:false}])
  assert.ok((await ref.get()).updateTime.isEqual(booked.updateTime))

  // Simulate a prior timeout where creation may have reached the provider.
  const uncertain=db.doc('orders/UNCERTAIN-PICKUP')
  await uncertain.set({status:'paid',payment:{status:'paid'},
    shipping:{status:'pending',pickup_state:'review'}})
  const before=await uncertain.get()
  const retry=await pickup(owner,[uncertain.id])
  assert.deepEqual(retry.issues,[{orderId:uncertain.id,code:'review'}])
  assert.deepEqual(retry.results,[])
  assert.ok((await uncertain.get()).updateTime.isEqual(before.updateTime))
  console.log('Pickup race, repeated booking, and unresolved claim OK')
}

async function trackingRecovery(db,browser,paidId){
  const ref=db.doc('orders/RECOVER-SHIPMENT')
  const providerId='MOCK-BTS-RECOVER-SHIPMENT'
  await ref.set({status:'paid',payment:{status:'paid'},createdAt:Timestamp.now(),
    shipping:{status:'pending',pickup_state:'review',biteship_order_id:providerId,
      customer_name:'Penerima Kedua',address:{detail:'Alamat kedua'}}})

  const staff=await browser.newPage({viewport:{width:390,height:844}})
  try{
    await staff.route('**/*',route=>['127.0.0.1','localhost'].includes(new URL(route.request().url()).hostname)
      ?route.continue():route.abort())
    await staff.goto(origin+'/login')
    await staff.locator('[name=email]').fill('gudang@zarqa.test')
    await staff.locator('[name=password]').fill('password123')
    await staff.locator('main button').click()
    await staff.waitForURL(origin+'/')
    await staff.goto(origin+'/seller/orders/'+ref.id)
    const check=staff.getByRole('button',{name:'Cek status kurir',exact:true})
    await check.click()
    await staff.getByText('Status pengiriman diperbarui.',{exact:true}).waitFor()
    const refreshed=await ref.get()
    assert.equal(refreshed.get('shipping.provider_status'),'confirmed')
    assert.equal(refreshed.get('shipping.status'),'ready_to_ship')
    assert.equal(refreshed.get('shipping.biteship_order_id'),providerId)
    assert.equal(refreshed.get('shipping.pickup_state'),'review')
    assert.equal(refreshed.get('payment.status'),'paid')
    await check.click()
    await staff.getByText('Status baru saja diperiksa. Tunggu 30 detik sebelum memeriksa lagi.',{exact:true}).waitFor()
    assert.ok((await ref.get()).updateTime.isEqual(refreshed.updateTime))
    console.log('Seller tracking recovery, preserved pickup claim and cooldown OK')

    const booked=db.doc('orders/'+paidId)
    const beforeLabel=await booked.get()
    await staff.goto(origin+'/seller/orders/'+paidId)
    await staff.getByRole('link',{name:'Label pengiriman',exact:true}).click()
    await staff.locator('.print-label').getByText('DEMO-RESI',{exact:true}).waitFor()
    assert.equal(await staff.locator('.print-label').count(),1)
    await staff.getByLabel('Ukuran kertas').selectOption('8x10cm')
    await staff.getByRole('button',{name:'Siapkan PDF resmi',exact:true}).click()
    await staff.getByText('Kiriman ini memakai label simulasi.',{exact:true}).waitFor()
    assert.equal(await staff.getByLabel('Ukuran kertas').inputValue(),'8x10cm')
    assert.equal(await staff.getByRole('link',{name:'Buka PDF label',exact:true}).count(),0)
    await staff.emulateMedia({media:'print'})
    assert.equal(await staff.locator('.label-controls').isVisible(),false)
    assert.equal(await staff.locator('.print-label').isVisible(),true)
    assert.ok((await booked.get()).updateTime.isEqual(beforeLabel.updateTime))
    console.log('Staff label preview, print layout and reprint without modifying shipment OK')

    await staff.emulateMedia({media:'screen'})
    const batch=db.batch()
    for(let index=0;index<21;index++){
      batch.set(db.doc('orders/BULK-OLDER-'+index),{
        status:'awaiting_payment',payment:{status:'pending'},
        createdAt:Timestamp.fromMillis(Date.now()-86400000-index),
      })
    }
    await batch.commit()
    await staff.goto(origin+'/seller/orders')
    const rows=staff.locator('.seller-order-row')
    await rows.nth(19).waitFor()
    assert.equal(await rows.count(),20)
    await staff.getByRole('link',{name:'Berikutnya',exact:true}).click()
    await rows.first().waitFor()
    assert.ok(await rows.count()<20)
    await staff.getByRole('link',{name:'Sebelumnya',exact:true}).click()
    await staff.getByRole('checkbox',{name:'Pilih label pesanan '+paidId,exact:true}).check()
    await staff.getByRole('checkbox',{name:'Pilih label pesanan '+ref.id,exact:true}).check()
    assert.equal(await staff.getByRole('checkbox',{name:'Pilih label pesanan BULK-OLDER-0',exact:true}).count(),0)
    await staff.getByRole('button',{name:'Pratinjau label terpilih',exact:true}).click()
    await staff.waitForURL('**/print-awb?ids=*')
    const labels=staff.locator('.print-label')
    await labels.nth(1).waitFor()
    assert.equal(await labels.count(),2)
    assert.match(await labels.first().innerText(),/Penerima Kedua/)
    assert.match(await labels.nth(1).innerText(),/DEMO-RESI/)
    const requests=await staff.evaluate(async ids=>{
      const start=orderIds=>window.firebaseRpc('call','biteship_bulk_labels',JSON.stringify({
        action:'start',orderIds,paperSize:'a4',
      }))
      return Promise.all([start(ids),start([...ids].reverse())])
    },[paidId,ref.id])
    assert.equal(requests[0].jobId,requests[1].jobId)
    assert.ok(requests.some(request=>request.status==='pending'))
    await staff.getByLabel('Ukuran kertas').selectOption('a4')
    await staff.getByRole('button',{name:'Siapkan PDF resmi gabungan',exact:true}).click()
    await staff.waitForURL(/[?&]job=[a-f0-9]{64}/)
    const jobId=new URL(staff.url()).searchParams.get('job')
    const job=db.doc('shipping_label_jobs/'+jobId)
    assert.equal(jobId,requests[0].jobId)
    assert.equal((await job.get()).get('status'),'pending')
    assert.equal(await staff.getByLabel('Ukuran kertas').inputValue(),'a4')
    const wrongSelection=await staff.evaluate(({jobId,paidId})=>window.firebaseRpc(
      'call','biteship_bulk_labels',JSON.stringify({
        action:'check',jobId,orderIds:[paidId,'BULK-OLDER-0'],
      })
    ),{jobId,paidId})
    assert.equal(wrongSelection.status,'missing')
    const directRead=await staff.evaluate(async jobId=>{
      try{
        await window.firebaseRpc('get','shipping_label_jobs/'+jobId,'null')
        return 'allowed'
      }catch(error){return error.code}
    },jobId)
    assert.equal(directRead,'permission-denied')
    const originalJob=(await job.get()).get('provider_job_id')
    await staff.getByRole('button',{name:'Siapkan PDF resmi gabungan',exact:true}).click()
    await staff.getByText('PDF sedang disiapkan. Cek kembali beberapa saat lagi.',{exact:true}).waitFor()
    assert.equal(new URL(staff.url()).searchParams.get('job'),jobId)
    assert.equal((await db.collection('shipping_label_jobs').get()).size,1)
    assert.equal((await job.get()).get('provider_job_id'),originalJob)
    await staff.reload()
    await staff.getByRole('button',{name:'Cek PDF gabungan',exact:true}).click()
    await staff.getByText('Simulasi PDF gabungan selesai untuk 2 pesanan.',{exact:true}).waitFor()
    assert.equal(await staff.getByRole('link',{name:'Buka PDF resmi gabungan',exact:true}).count(),0)
    assert.equal((await job.get()).get('status'),'completed')
    assert.equal((await job.get()).get('url'),undefined)
    await staff.getByRole('button',{name:'Cek PDF gabungan',exact:true}).click()
    await staff.getByText('Tunggu 10 detik sebelum mengecek kembali.',{exact:true}).waitFor()
    console.log('Bulk label job creates once, resumes after reload, and throttles status checks OK')
    await staff.emulateMedia({media:'print'})
    assert.equal(await labels.first().evaluate(label=>getComputedStyle(label).breakAfter),'page')
    assert.equal(await labels.last().evaluate(label=>getComputedStyle(label).breakAfter),'auto')
    const pdf=await staff.pdf()
    assert.equal((Buffer.from(pdf).toString('latin1').match(/\/Type\s*\/Page\b/g)||[]).length,2)
    assert.equal(await staff.locator('.label-controls').isVisible(),false)
    await staff.emulateMedia({media:'screen'})
    await staff.goto(origin+'/seller/orders/print-awb?ids='+[paidId,paidId,'BULK-OLDER-0'].join(','))
    await staff.getByText('1 pesanan dilewati karena tidak ditemukan atau labelnya belum tersedia.').waitFor()
    assert.equal(await labels.count(),1)
    assert.ok((await booked.get()).updateTime.isEqual(beforeLabel.updateTime))
    assert.ok((await ref.get()).updateTime.isEqual(refreshed.updateTime))
    console.log('Seller order pagination, selected batch labels, page breaks, duplicate and ineligible orders OK')
  }finally{await staff.close()}
}

async function returnsFlow(page,browser,db,orderId){
  const order=db.doc('orders/'+orderId)
  const record=db.doc('return_requests/'+orderId)
  const previous=(await order.get()).data()
  const product=db.doc('products/'+previous.items[0].productId)
  const inventory=(await product.get()).get('variants')
  const reason='Jahitan pada bagian lengan terlepas.'
  const note='Pengajuan disetujui. Hubungi toko untuk petunjuk pengiriman barang.'

  await page.getByText('Ajukan retur',{exact:true}).click()
  await page.getByLabel('Alasan pengajuan').fill(reason)
  await page.getByRole('button',{name:'Kirim pengajuan retur',exact:true}).click()
  await page.getByText('Retur menunggu peninjauan',{exact:true}).waitFor()
  const original=await record.get()
  assert.equal(original.get('reason'),reason)

  const retry=await page.evaluate(id=>window.firebaseRpc('call','submit_return_request',JSON.stringify({
    orderId:id,reason:'Keterangan berulang',
  })),orderId)
  assert.equal(retry.status,'submitted')
  assert.ok((await record.get()).updateTime.isEqual(original.updateTime))
  const direct=await page.evaluate(async id=>{
    try{
      await window.firebaseRpc('save','return_requests/'+id,JSON.stringify({status:'approved'}))
      return 'allowed'
    }catch(error){return error.code}
  },orderId)
  assert.equal(direct,'permission-denied')

  const staff=await browser.newPage({viewport:{width:390,height:844}})
  try{
    await staff.route('**/*',route=>['127.0.0.1','localhost'].includes(new URL(route.request().url()).hostname)
      ?route.continue():route.abort())
    const login=async account=>{
      await staff.goto(origin+'/login')
      await staff.locator('[name=email]').fill(account+'@zarqa.test')
      await staff.locator('[name=password]').fill('password123')
      await staff.locator('main button').click()
      await staff.waitForURL(origin+'/')
    }

    await login('gudang')
    await staff.goto(origin+'/seller/returns')
    await staff.getByRole('link',{name:orderId,exact:true}).click()
    await staff.getByText(reason,{exact:true}).waitFor()
    assert.equal(await staff.getByRole('button',{name:'Simpan keputusan',exact:true}).count(),0)
    const denied=await staff.evaluate(async id=>{
      try{
        await window.firebaseRpc('call','review_return_request',JSON.stringify({
          orderId:id,decision:'approved',decisionNote:'Tidak berwenang',
        }))
        return 'allowed'
      }catch(error){return error.code}
    },orderId)
    assert.equal(denied,'functions/permission-denied')
    await staff.goto(origin+'/profile')
    await staff.getByRole('button',{name:'Keluar',exact:true}).click()
    await staff.waitForURL(origin+'/')

    await login('owner')
    await staff.goto(origin+'/seller/returns')
    await staff.getByRole('link',{name:orderId,exact:true}).click()
    await staff.getByLabel('Keputusan').waitFor()
    const wrongBuyer=await staff.evaluate(async id=>{
      try{
        await window.firebaseRpc('call','submit_return_request',JSON.stringify({
          orderId:id,reason:'Akun lain',
        }))
        return 'allowed'
      }catch(error){return error.code}
    },orderId)
    assert.equal(wrongBuyer,'functions/not-found')
    await staff.getByLabel('Keputusan').selectOption('approved')
    await staff.getByLabel('Pesan untuk pembeli').fill(note)
    await staff.getByRole('button',{name:'Simpan keputusan',exact:true}).click()
    await staff.getByText(note,{exact:true}).waitFor()
    await page.getByText('Pengajuan retur disetujui',{exact:true}).waitFor()
    await page.getByText(note,{exact:true}).waitFor()
    const approved=await record.get()
    assert.equal(approved.get('status'),'approved')
    const conflicting=await staff.evaluate(async id=>{
      try{
        await window.firebaseRpc('call','review_return_request',JSON.stringify({
          orderId:id,decision:'declined',decisionNote:'Percobaan mengubah keputusan',
        }))
        return 'allowed'
      }catch(error){return error.code}
    },orderId)
    assert.equal(conflicting,'functions/failed-precondition')
    assert.ok((await record.get()).updateTime.isEqual(approved.updateTime))
    const prematureReceipt=await staff.evaluate(async id=>{
      try{
        await window.firebaseRpc('call','advance_return_request',JSON.stringify({orderId:id,action:'receive'}))
        return 'allowed'
      }catch(error){return error.code}
    },orderId)
    assert.equal(prematureReceipt,'functions/failed-precondition')

    await page.getByLabel('Kurir pengembalian').fill('JNE')
    await page.getByLabel('Nomor resi pengembalian').fill('DEMO-RETUR-001')
    await page.getByRole('button',{name:'Simpan resi pengembalian',exact:true}).click()
    await page.getByText('Resi pengembalian tercatat',{exact:true}).waitFor()
    const shipped=await record.get()
    assert.deepEqual(shipped.get('return_shipping'),{courier:'JNE',waybill:'DEMO-RETUR-001'})
    const submittedAgain=await page.evaluate(id=>window.firebaseRpc(
      'call','advance_return_request',JSON.stringify({
        orderId:id,action:'ship',courier:'JNE',waybill:'DEMO-RETUR-001',
      }),
    ),orderId)
    assert.equal(submittedAgain.status,'return_shipped')
    assert.ok((await record.get()).updateTime.isEqual(shipped.updateTime))

    await staff.goto(origin+'/profile')
    await staff.getByRole('button',{name:'Keluar',exact:true}).click()
    await staff.waitForURL(origin+'/')
    await login('gudang')
    await staff.goto(origin+'/seller/returns')
    await staff.getByRole('link',{name:orderId,exact:true}).click()
    await staff.getByText('JNE · Resi DEMO-RETUR-001',{exact:true}).waitFor()
    await staff.getByRole('button',{name:'Catat paket retur diterima',exact:true}).click()
    await page.getByText('Paket retur diterima',{exact:true}).waitFor()
    assert.equal((await record.get()).get('status'),'received')

    const inspection='Paket diterima. Kondisi barang perlu ditinjau owner.'
    await staff.getByLabel('Hasil pemeriksaan').selectOption('needs_review')
    await staff.getByLabel('Pesan hasil untuk pembeli').fill(inspection)
    await staff.getByRole('button',{name:'Simpan hasil pemeriksaan',exact:true}).click()
    await page.getByText('Pemeriksaan retur perlu peninjauan',{exact:true}).waitFor()
    await page.getByText(inspection,{exact:true}).waitFor()
    const inspected=await record.get()
    assert.equal(inspected.get('status'),'inspection_review')
    assert.ok(inspected.get('receivedAt'))
    assert.ok(inspected.get('inspectedAt'))
    await staff.getByText('Menunggu tindak lanjut owner atas hasil pemeriksaan.',{exact:true}).waitFor()

    const draftRef=record.collection('internal').doc('refund_draft')
    const callResolution=(page,data)=>page.evaluate(async data=>{
      try{
        return await window.firebaseRpc('call','resolve_return_request',JSON.stringify(data))
      }catch(error){return {code:error.code}}
    },{orderId,...data})
    assert.equal((await callResolution(staff,{action:'draft',amount:10000,note:'Uji akses gudang'})).code,
      'functions/permission-denied')

    await staff.goto(origin+'/profile')
    await staff.getByRole('button',{name:'Keluar',exact:true}).click()
    await staff.waitForURL(origin+'/')
    await login('owner')
    await staff.goto(origin+'/seller/returns')
    await staff.getByRole('link',{name:orderId,exact:true}).click()
    await staff.getByText('Siapkan draf refund',{exact:true}).click()
    const tooMuch=await callResolution(staff,{action:'draft',amount:previous.financials.total+1,note:'Melebihi total'})
    assert.equal(tooMuch.code,'functions/invalid-argument')
    assert.equal((await draftRef.get()).exists,false)
    const draftNote='Catatan keuangan internal untuk draf.'
    await staff.getByLabel('Nominal draf (rupiah)').fill('10000')
    await staff.getByLabel('Catatan internal refund').fill(draftNote)
    await staff.getByRole('button',{name:'Simpan draf refund',exact:true}).click()
    await staff.getByText('Draf refund internal',{exact:true}).waitFor()
    await page.getByText('Tindak lanjut refund sedang diproses',{exact:true}).waitFor()
    const draft=await draftRef.get()
    assert.equal(draft.get('amount'),10000)
    assert.equal(draft.get('status'),'draft')
    assert.equal(await page.getByText(draftNote,{exact:true}).count(),0)
    assert.deepEqual(await callResolution(staff,{action:'draft',amount:10000,note:draftNote}),{status:'refund_drafted'})
    assert.ok((await draftRef.get()).updateTime.isEqual(draft.updateTime))
    const buyerDirect=await page.evaluate(async path=>{
      try{
        await window.firebaseRpc('get',path,'null')
        return 'allowed'
      }catch(error){return error.code}
    },draftRef.path)
    assert.equal(buyerDirect,'permission-denied')

    await staff.getByRole('button',{name:'Tarik draf refund',exact:true}).click()
    await staff.getByText('Tutup retur tanpa refund',{exact:true}).click()
    await page.getByText('Pemeriksaan retur perlu peninjauan',{exact:true}).waitFor()
    assert.equal((await draftRef.get()).get('status'),'withdrawn')
    const closingNote='Owner sudah menyelesaikan peninjauan. Pengajuan ditutup.'
    await staff.getByLabel('Alasan penutupan untuk pembeli').fill(closingNote)
    await staff.getByRole('button',{name:'Konfirmasi penutupan retur',exact:true}).click()
    await page.getByText('Retur ditutup tanpa refund',{exact:true}).waitFor()
    await page.getByText(closingNote,{exact:true}).waitFor()

    const current=(await order.get()).data()
    for(const key of ['status','payment','shipping','financials'])assert.deepEqual(current[key],previous[key])
    assert.deepEqual((await product.get()).get('variants'),inventory)
    console.log('Return owner follow-up, private refund draft, withdrawal and closure with unchanged payment and stock OK')

    const movement=record.collection('internal').doc('inventory')
    const stockNote='Satu barang layak dijual kembali.'
    const stockCall=(page,items)=>page.evaluate(async data=>{
      try{
        return await window.firebaseRpc('call','record_return_inventory',JSON.stringify(data))
      }catch(error){return {code:error.code}}
    },{orderId,action:'restock',items,note:stockNote})
    assert.equal((await stockCall(page,[{index:0,quantity:1}])).code,'functions/permission-denied')
    assert.equal((await stockCall(staff,[{index:0,quantity:previous.items[0].quantity+1}])).code,
      'functions/invalid-argument')
    assert.equal((await movement.get()).exists,false)
    assert.deepEqual((await product.get()).get('variants'),inventory)

    await staff.getByText('Catat keputusan stok',{exact:true}).click()
    await staff.getByLabel('Keputusan stok',{exact:true}).selectOption('restock')
    await staff.locator('input[name=qty_0]').fill('1')
    await staff.getByLabel('Catatan keputusan stok').fill(stockNote)
    await staff.getByRole('button',{name:'Simpan keputusan stok',exact:true}).click()
    await staff.getByText('Barang sudah dikembalikan ke stok.',{exact:true}).waitFor()
    const recorded=await movement.get()
    assert.equal(recorded.get('status'),'restocked')
    const sku=previous.items[0].sku
    const expectedInventory=inventory.map(row=>row.sku===sku?{...row,stock:row.stock+1}:row)
    assert.deepEqual((await product.get()).get('variants'),expectedInventory)
    assert.deepEqual(await stockCall(staff,[{index:0,quantity:1}]),{status:'restocked'})
    assert.ok((await movement.get()).updateTime.isEqual(recorded.updateTime))
    assert.deepEqual((await product.get()).get('variants'),expectedInventory)
    assert.equal(await page.getByText(stockNote,{exact:true}).count(),0)
    const afterInventory=(await order.get()).data()
    for(const key of ['status','payment','shipping','financials','return_request']){
      assert.deepEqual(afterInventory[key],current[key])
    }
    await staff.goto(origin+'/seller/returns')
    await staff.getByText('Tidak ada retur aktif di halaman ini.',{exact:true}).waitFor()
    console.log('Return stock caps, owner permission, audit record and unchanged reservations OK')
  }finally{await staff.close()}
}

async function scheduledRecovery(db){
  const due=Date.now()/1000-60
  const jobs=Array.from({length:9},(_,i)=>db.doc('orders/SCHEDULED-SHIP-'+i))
  const terminal=db.doc('orders/SCHEDULED-DELIVERED')
  const later=db.doc('orders/SCHEDULED-FUTURE')
  const batch=db.batch()
  const shipping=(id,status,reconcile_due_at)=>({status,reconcile_due_at,
    biteship_order_id:'MOCK-BTS-'+id,pickup_state:'booked'})
  for(const [i,ref] of jobs.entries()){
    batch.set(ref,{status:'processing',payment:{status:'paid'},shipping:shipping(ref.id,'ready_to_ship',due+i)})
  }
  batch.set(terminal,{status:'shipped',payment:{status:'paid'},shipping:shipping(terminal.id,'delivered',due-1)})
  batch.set(later,{status:'processing',payment:{status:'paid'},shipping:shipping(later.id,'ready_to_ship',due+1000)})
  await batch.commit()

  const invoke=()=>{
    const demo=path.resolve(__dirname,'../.rust-local/e2e/functions')
    return JSON.parse(execFileSync(path.join(demo,'venv/Scripts/python.exe'),[
      '-c','import json; from services.shipment_sync import recover_due_shipments; print(json.dumps(recover_due_shipments(demo=True)))'
    ],{cwd:demo,encoding:'utf8',env:{
      ...process.env,FIREBASE_CONFIG:JSON.stringify({projectId:'demo-zarqa'})
    }}))
  }
  const tracked=async()=> (await db.getAll(...jobs)).filter(doc=>doc.get('shipping.provider_status')==='confirmed')
  assert.deepEqual(invoke(),{checked:7,updated:7,skipped:1,failed:0})
  assert.equal((await tracked()).length,7)
  assert.equal((await terminal.get()).get('shipping.reconcile_due_at'),undefined)
  assert.equal((await later.get()).get('shipping.provider_status'),undefined)
  assert.deepEqual(invoke(),{checked:2,updated:2,skipped:0,failed:0})
  const recovered=await tracked()
  assert.equal(recovered.length,9)
  assert.ok(recovered.every(order=>order.get('shipping.reconcile_due_at')>Date.now()/1000+3500))
  assert.deepEqual(invoke(),{checked:0,updated:0,skipped:0,failed:0})
  assert.ok((await jobs[0].get()).updateTime.isEqual(recovered[0].updateTime))
  console.log('Scheduled recovery batch cap, reschedule, terminal cleanup and duplicate run OK')
}

async function orderPagination(page,db,ownOrder){
  const {userId,createdAt}= (await db.doc('orders/'+ownOrder).get()).data()
  const batch=db.batch()
  // Identical timestamps verify the document ID tie-breaker. The last row models a legacy number.
  const ids=Array.from({length:24},(_,i)=>'PAGED-'+String(i).padStart(2,'0'))
  for(const [i,id] of ids.entries()){
    batch.set(db.doc('orders/'+id),{
      userId,status:'completed',
      createdAt:i===0?createdAt.toMillis():new Timestamp(createdAt.seconds,123000),
      items:[{name:'Produk uji pesanan'}],financials:{total:65000}
    })
  }
  batch.set(db.doc('orders/PAGED-FOREIGN'),{
    userId:'different-customer',status:'completed',createdAt
  })
  await batch.commit()

  await page.goto(origin+'/orders?status=completed')
  const cards=page.locator('.order-card small')
  await cards.nth(19).waitFor()
  const first=await cards.allTextContents()
  assert.deepEqual(first,ids.slice(4).reverse())
  await page.getByRole('link',{name:'Berikutnya',exact:true}).click()
  await cards.nth(3).waitFor()
  assert.deepEqual(await cards.allTextContents(),ids.slice(0,4).reverse())
  assert.equal(await page.getByRole('link',{name:'Berikutnya',exact:true}).count(),0)
  await page.reload()
  await cards.nth(3).waitFor()
  assert.deepEqual(await cards.allTextContents(),ids.slice(0,4).reverse())
  await page.getByRole('link',{name:'Sebelumnya',exact:true}).click()
  await cards.nth(19).waitFor()
  assert.deepEqual(await cards.allTextContents(),first)
  console.log('Buyer order pagination, filters, reload, previous page and ownership OK')
}

async function nextShipmentFollowup(page,owner,db,origin,paidId){
  const source=(await db.doc('orders/'+paidId).get()).data()
  delete source.return_request
  const shipping=(id,providerStatus)=>({...source.shipping,status:'cancelled',provider_status:providerStatus,
    biteship_order_id:'MOCK-BTS-'+id,waybill_number:'RESI-'+id,pickup_state:'booked',
    history:[{status:'cancelled',provider_status:providerStatus,at:1767398400}]})
  const returned=db.doc('orders/NEXT-FOLLOW-RETURNED')
  const disposed=db.doc('orders/NEXT-FOLLOW-DISPOSED')
  await returned.set({...source,id:returned.id,status:'shipped',shipping:shipping(returned.id,'returned')})
  await disposed.set({...source,id:disposed.id,status:'shipped',shipping:shipping(disposed.id,'disposed')})
  try{
    await owner.goto(origin+'/seller/orders/'+returned.id)
    const panel=owner.getByRole('region',{name:'Tindak lanjut pengiriman'})
    await panel.getByLabel('Catatan').fill('Alamat dikonfirmasi ulang.')
    await panel.getByRole('button',{name:'Kirim ulang',exact:true}).click()
    await owner.getByText('Resi sebelumnya: RESI-'+returned.id).waitFor()
    const reshipped=(await returned.get()).data()
    assert.equal(reshipped.status,'paid')
    assert.equal(reshipped.shipping.status,'pending')
    assert.equal(reshipped.shipping.biteship_order_id,undefined)

    await owner.goto(origin+'/seller/orders/'+disposed.id)
    await panel.getByText(/tidak dapat dikirim ulang/).waitFor()
    assert.equal(await panel.getByRole('button',{name:'Kirim ulang'}).count(),0)
    await panel.getByLabel('Catatan').fill('Refund via transfer.')
    owner.once('dialog',dialog=>dialog.accept())
    await panel.getByRole('button',{name:'Batalkan dan refund'}).click()
    await owner.getByText(/^Tindak lanjut: Dibatalkan dan direfund/).waitFor()
    assert.equal((await disposed.get()).get('status'),'cancelled')
    await page.goto(origin+'/orders/'+disposed.id)
    await page.getByText('Pengiriman tidak dilanjutkan',{exact:true}).waitFor()
    console.log('Next owner reship and refund follow-up for failed shipments OK')
  }finally{
    await returned.delete()
    await disposed.delete()
  }
}

async function nextShippingStatus(page,owner,db,origin,paidId){
  const source=(await db.doc('orders/'+paidId).get()).data()
  delete source.return_request
  const ref=db.doc('orders/NEXT-SHIPPING-RETURN')
  await ref.set({...source,id:ref.id,status:'shipped',createdAt:new Date(2026,3,1),
    shipping:{...source.shipping,status:'in_transit',provider_status:'return_in_transit',waybill_number:'RESI-KEMBALI',
      history:[
        {status:'ready_to_ship',provider_status:'confirmed',at:1767225600},
        {status:'in_transit',provider_status:'in_transit',at:1767312000},
        {status:'in_transit',provider_status:'return_in_transit',at:1767398400},
      ]}})
  try{
    await page.goto(origin+'/orders/'+ref.id)
    const status=page.getByRole('region',{name:'Status pengiriman'})
    await status.getByText('Paket dalam perjalanan kembali ke pengirim',{exact:true}).first().waitFor()
    await status.getByText(/Paket sedang dikembalikan ke toko/).waitFor()
    const history=status.getByRole('list',{name:'Riwayat pengiriman'}).getByRole('listitem')
    assert.equal(await history.count(),3)
    assert.match(await history.first().innerText(),/^Paket dalam perjalanan kembali ke pengirim/)
    assert.match(await history.last().innerText(),/^Siap dikirim/)

    await owner.goto(origin+'/seller/orders/'+ref.id)
    await owner.getByText(/^Perlu tindakan: Paket dalam perjalanan kembali ke pengirim/).waitFor()
    assert.equal(await owner.getByRole('list',{name:'Riwayat pengiriman'}).getByRole('listitem').count(),3)
    console.log('Next buyer and staff see a returning package with its shipping history')
  }finally{
    await ref.delete()
  }
}

module.exports=async function verify(page,browser){
  assert.equal(process.env.GCLOUD_PROJECT,'demo-zarqa')
  assert.equal(process.env.FIRESTORE_EMULATOR_HOST,'127.0.0.1:8080')
  const app=initializeApp({projectId:'demo-zarqa'})
  const db=getFirestore(app)
  try{
    const paidId=new URL(page.url()).pathname.split('/').pop()
    await page.evaluate(id=>{
      const rpc=window.firebaseRpc
      window.liveOrderReads=0
      window.firebaseRpc=(op,path,raw)=>{
        if(op==='get' && path==='orders/'+id)window.liveOrderReads++
        return rpc(op,path,raw)
      }
    },paidId)
    const query=await notify(db,paidId,'settlement')
    const line=page.locator('.order-timeline [aria-current=step]')
    await line.filter({hasText:'Dibayar'}).waitFor()
    const shipment=db.doc('orders/'+paidId)
    const providerId='MOCK-BTS-'+paidId
    await pickupRace(db,paidId)
    const shippingNotice=(status,secret,waybill='DEMO-RESI')=>fetch(
      'http://127.0.0.1:5001/demo-zarqa/us-central1/biteship_webhook',{
        method:'POST',headers:{
          'content-type':'application/json','X-Zarqa-Biteship-Secret':secret
        },
        body:JSON.stringify({
          order_id:providerId,status,courier_waybill_id:waybill,event:'order.status'
        })
      })
    const webhookSecret=process.env.BITESHIP_WEBHOOK_SECRET
    const endpoint='http://127.0.0.1:5001/demo-zarqa/us-central1/biteship_webhook'
    assert.equal((await fetch(endpoint,{method:'POST',headers:{'content-type':'application/json'}})).status,204)
    assert.equal((await shipment.get()).get('shipping.status'),'ready_to_ship')
    assert.equal((await fetch(endpoint,{method:'POST',headers:{'content-type':'application/json'},body:'{}'})).status,401)
    assert.equal((await shippingNotice('delivered','wrong')).status,401)
    assert.equal((await shipment.get()).get('shipping.status'),'ready_to_ship')
    assert.equal((await shippingNotice('in_transit',webhookSecret)).status,204)
    await page.getByText('DEMO-RESI',{exact:true}).waitFor()
    assert.equal(await line.innerText(),'Dikirim')
    assert.equal(await page.evaluate(()=>window.liveOrderReads),0)
    console.log('Live Firestore status and waybill without refetching the order OK')
    await page.goto(origin+'/orders?status=shipping')
    await page.getByRole('link',{name:'Lihat detail pesanan '+paidId,exact:true}).click()
    await page.getByText('DEMO-RESI',{exact:true}).waitFor()
    assert.equal(await page.locator('.order-timeline [aria-current=step]').innerText(),'Dikirim')
    await page.getByText('Dalam perjalanan',{exact:true}).waitFor()
    assert.equal(await page.getByText('Ajukan retur',{exact:true}).count(),0)
    assert.equal((await shippingNotice('on_hold',webhookSecret)).status,204)
    await page.getByText('Pengiriman tertunda',{exact:true}).waitFor()
    // Biteship documents camelCase status names as well as snake_case.
    assert.equal((await shippingNotice('droppingOff',webhookSecret)).status,204)
    await page.getByText('Kurir sedang mengantar paket',{exact:true}).waitFor()
    assert.deepEqual((await shipment.get()).get('shipping.history').map(entry=>entry.provider_status).slice(-3),
      ['in_transit','on_hold','dropping_off'])
    assert.equal((await shippingNotice('delivered',webhookSecret)).status,204)
    await page.getByRole('button',{name:'Pesanan diterima',exact:true}).waitFor()
    const delivered=await shipment.get()
    assert.equal((await shippingNotice('delivered',webhookSecret)).status,204)
    assert.equal((await shippingNotice('picked',webhookSecret,'OLD-RESI')).status,204)
    const afterReplay=await shipment.get()
    assert.ok(afterReplay.updateTime.isEqual(delivered.updateTime))
    assert.equal(afterReplay.get('shipping.waybill_number'),'DEMO-RESI')
    console.log('Biteship webhook auth, hold, delivery, duplicate and stale events OK')
    await returnsFlow(page,browser,db,paidId)
    await page.goto(origin+'/product/'+encodeURIComponent(query.get('productId')))
    await page.waitForSelector('html[data-hydrated=yes]')
    await page.locator('.sizes button:not(:disabled)').first().click()
    await page.click('[value=buy]')
    await page.waitForURL('**/checkout?product=*')
    await require('./addresses.cjs').direct(page)
    await page.click('[value=pay]')
    await page.waitForURL('**/orders/*')
    await notify(db,new URL(page.url()).pathname.split('/').pop(),'expire')
    await verifyRoles(new URL(page.url()).pathname.split('/').pop())
    await trackingRecovery(db,browser,paidId)
    await scheduledRecovery(db)
    await require('./addresses.cjs').book(page)
    await orderPagination(page,db,paidId)
    await nextCheckout(browser,db,query,paidId,page)
    if(process.env.ZARQA_RELEASE_BUILD==='yes')await require('./checkout-metrics.cjs')(db)
    await require("./phase2.cjs").pagination(db,browser)
  }finally{await deleteApp(app)}
}
