const assert = require('node:assert/strict')
const pathForPreview=()=>require('node:path').resolve(__dirname,'../.rust-local/e2e/catalog.png')
const origin='http://127.0.0.1:3100'

module.exports=async function phase2(page,browser){
 const plain=await browser.newPage({javaScriptEnabled:false})
 await plain.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort())
 const html=await plain.goto(origin+'/')
 assert.equal(html.status(),200)
 assert.equal(await plain.locator('.card').count(),10)
 assert.equal((await html.text()).includes('base_hpp'),false)
 await plain.locator('.categories a').nth(1).click()
 assert.ok(await plain.locator('.card').count()>0)
 await plain.goto(origin+'/search?q=tidakada123')
 assert.equal(await plain.locator('.empty').count(),1)
 await plain.close()
 console.log('SSR, category and empty search without JavaScript OK')

 await page.waitForSelector('html[data-hydrated=yes]',{timeout:12000})
 const prices=()=>page.locator('.card strong').evaluateAll(els=>els.map(e=>Number(e.textContent.replace(/\D/g,''))))
 for(const width of [360,390,768,1440]){
    await page.setViewportSize({width,height:844})
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width)
 }
 await page.setViewportSize({width:390,height:844})
 await page.screenshot({path:pathForPreview()})
 await page.selectOption('.toolbar select','low')
 const sorted=await prices()
 assert.equal(sorted.length,10)
 assert.deepEqual(sorted,[...sorted].sort((a,b)=>a-b))
 await page.selectOption('.toolbar select','high')
 assert.deepEqual(await prices(),[...sorted].reverse())
 await page.locator('.toolbar input').check()
 console.log('Leptos hydration, price sorting and 4 viewport widths OK')

 const request=page.request
 const identity=await request.get(origin+'/api/session')
 assert.equal(identity.status(),200)
 assert.equal((await identity.json()).role,'customer')
 const cookies=await page.context().cookies()
 assert.ok(cookies.find(c=>c.name==='zarqa_session'&&c.httpOnly))
 assert.equal((await request.get(origin+'/seller/dashboard')).status(),403)
 assert.equal((await request.delete(origin+'/api/session',{headers:{Origin:'https://example.org'}})).status(),403)
 for(const name of ['gudang','owner']){
    const ctx=await browser.newContext()
    const api=ctx.request
    assert.equal((await api.get(origin+'/seller/dashboard',{maxRedirects:0})).status(),303)
    const auth=await api.post('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-key',
      {data:{email:name+'@zarqa.test',password:'password123',returnSecureToken:true}})
    const {idToken}=await auth.json()
    const headers={Origin:origin}
    const login=await api.post(origin+'/api/session',{headers,data:{idToken}})
    assert.equal(login.status(),200)
    assert.equal((await api.get(origin+'/seller/dashboard',{maxRedirects:0})).status(),200)
    assert.equal((await api.get(origin+'/seller/users')).status(),name==='owner'?200:403)
    assert.equal((await api.delete(origin+'/api/session',{headers})).status(),204)
    assert.equal((await api.get(origin+'/api/session')).status(),401)
    await ctx.close()
 }
 console.log('Axum sessions, staff gates and logout OK')
}

module.exports.pagination=async function pagination(db,browser){
 assert.equal(db.projectId,'demo-zarqa')
 const batch=db.batch()
 for(let i=0;i<51;i++){
   const id='zzzz-phase2-'+String(i).padStart(2,'0')
   batch.set(db.doc('products/'+id),{name:'Koleksi Uji '+i,category:'Uji Paginasi',price:120000,
     isActive:i<50,variants:[{stock:i===49?0:2,reserved:0}]})
 }
 await batch.commit()
 const p=await browser.newPage({javaScriptEnabled:false})
 try{
   await p.goto(origin+'/search?q=Koleksi%20Uji')
   const ids=()=>p.locator('.card').evaluateAll(els=>els.map(e=>e.href))
   const first=await ids()
   assert.equal(first.length,48)
   await p.locator('.more a').click()
   const second=await ids()
   assert.equal(second.length,2)
   assert.equal(new Set([...first,...second]).size,50)
   await p.goto(origin+'/kategori/uji-paginasi')
   assert.equal((await ids()).length,48)
   await p.goto(origin+'/search?q=Koleksi%20Uji%2049')
   assert.equal((await ids()).length,1)
   assert.equal(await p.locator('.out').count(),1)
   console.log('Pagination, deep search, inactive product exclusion and sold-out badge OK')
 }finally{await p.close()}
}
