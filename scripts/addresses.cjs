const assert=require('node:assert/strict')
const path=require('node:path')
const origin='http://127.0.0.1:3100'

async function complete(form,label,street){
  const fields={label,recipientName:'Pembeli Demo',phone:'081234567890',
    province:'Provinsi Contoh',city:'Kota Contoh',district:'Taman',postalCode:'01234',detail:street}
  for(const [key,value] of Object.entries(fields))await form.locator('[name='+key+']').fill(value)
  assert.equal(await form.locator('[name=district_id]').count(),0)
  await form.locator('button').click()
}

exports.first=async page=>{
 await page.locator('.cart-total a').click()
 await page.waitForURL('**/checkout')
 const initial=await page.locator('.line-item').innerText()
 await complete(page.locator('.address-form'),'Rumah','Jalan Contoh 1')
 await page.waitForSelector('.destination')
 assert.equal(page.url(),origin+'/checkout')
 assert.equal(await page.locator('.line-item').innerText(),initial)
 assert.match(await page.locator('.destination').innerText(),/Jalan Contoh 1/)
 console.log('First address in cart checkout OK')
}

exports.direct=async page=>{
 const url=page.url()
 await page.waitForSelector('.destination')
 const initial=await page.locator('.line-item').innerText()
 await page.locator('.new-address summary').click()
 await complete(page.locator('.address-form'),'Kantor','Jalan Contoh 2')
 await page.locator('.destination').filter({hasText:'Jalan Contoh 2'}).waitFor()
 assert.equal(page.url(),url)
 assert.equal(await page.locator('.line-item').innerText(),initial)
 await page.selectOption('select[name=address]',{index:0})
 await page.locator('.destination').filter({hasText:'Jalan Contoh 1'}).waitFor()
 await page.selectOption('select[name=rate]',{index:1})
 await page.locator('.breakdown').filter({hasText:'Rp13.000'}).waitFor()
 assert.equal(page.url(),url)
 console.log('Buy now, second address, destination and courier changes OK')
}

exports.book=async page=>{
 await page.goto(origin+'/profile/addresses')
 const office=page.locator('.address-card').filter({hasText:'Kantor'})
 await office.locator('[value=defaultAddress]').click()
 await office.locator('.address-title span').waitFor()
 await office.locator('summary').first().click()
 await office.locator('textarea').fill('Jalan Contoh 3')
 await office.locator('.address-form button').click()
 await office.locator('p').filter({hasText:'Jalan Contoh 3'}).waitFor()
 await page.screenshot({path:path.resolve(__dirname,'../.rust-local/e2e/addresses.png')})
 await office.locator('.book-actions summary').click()
 await office.locator('[value=removeAddress]').click()
 await office.waitFor({state:'detached'})
 assert.equal(await page.locator('.address-card').count(),1)
 assert.equal(await page.locator('.address-title span').innerText(),'Utama')
 console.log('Address edit, default, confirmed removal and fallback OK')
}