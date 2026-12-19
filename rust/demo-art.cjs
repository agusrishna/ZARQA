// Original flat-lay illustrations for the offline sample catalog only.
const {writeFileSync}=require('node:fs')
const designs={
 'kemeja-flanel-premium':['#903a34','#e6d5ca','plaid'],
 'kaos-polos-combed-30s':['#f7f5ed','#d6d8d7','tee'],
 'celana-chino-slimfit':['#bc9b70','#ece7dc','pants'],
 'jaket-bomber-denim':['#46617a','#d7e0e6','denim'],
 'hoodie-oversize-fleece':['#9b9c98','#e9e1d9','hood'],
 'kemeja-batik-modern':['#76513f','#ede0c8','batik'],
 'celana-jogger-training':['#353941','#dadbd8','jogger'],
 'polo-shirt-pique':['#25364b','#e2ded5','polo'],
 'sweater-rajut-katun':['#e9d3ab','#d2c8ba','knit'],
 'jaket-parasut-waterproof':['#30413e','#d8e0d5','shell']
}
function draw([color,bg,kind],back=false){
 const pants=['pants','jogger'].includes(kind),short=['tee','polo','batik'].includes(kind)
 const collar=['batik','plaid','polo'].includes(kind)
 const zip=['denim','shell'].includes(kind)
 const shape=pants?'M113 38 Q200 43 287 38 L295 108 L281 360 L219 360 L200 147 L181 360 L119 360 L105 108Z':
 short?'M156 57 L93 80 Q70 90 33 179 L90 202 L108 166 L104 339 Q200 348 296 339 L292 166 L310 202 L367 179 Q330 90 307 80 L244 57 Q200 80 156 57Z':
 'M155 57 L88 85 Q64 101 54 164 L24 311 L79 326 L112 188 L103 337 Q200 347 297 337 L288 188 L321 326 L376 311 L346 164 Q336 101 312 85 L245 57 Q200 80 155 57Z'
 const motif=kind==='plaid'?'<path d="M0 11H48M12 0V48" stroke="#1c252f" opacity=".67" stroke-width="17"/><path d="M0 31H48M30 0V48" stroke="#fbe7cb" opacity=".6" stroke-width="2"/>':
 kind==='batik'?'<path d="M0 24L24 0L48 24L24 48Z M12 24L24 12L36 24L24 36Z" fill="none" stroke="#ecc784" stroke-width="3"/><circle cx="24" cy="24" r="4" fill="#faebbe"/>':
 kind==='knit'?'<path d="M4 0L8 6L12 0M4 8L8 14L12 8" stroke="#765b39" opacity=".22" fill="none"/>':''
 const pocket='<path d="M232 135H275V183L254 191L232 183Z" fill="#000" fill-opacity=".06"/><path d="M232 143H275"/>'
 const buttons=Array.from({length:kind==='polo'?2:6},(_,i)=>'<circle cx="200" cy="'+(119+i*37)+'" r="3.6" fill="#fff" stroke="#222"/>').join('')
 const top=(back?'<path d="M90 100Q200 126 310 100"/>':
 (collar?'<path d="M194 78H206V'+(kind==='polo'? '162':'340')+'H194Z" fill="#000" fill-opacity=".12"/>'+buttons+pocket:
 zip?'<path d="M200 65V341" stroke="#171b22" stroke-width="7"/><path d="M200 72V339" stroke="#c6c4b5" stroke-dasharray="2 3"/><path d="M127 270L160 227M273 270L240 227" stroke-width="7"/>'+ (kind==='denim'?pocket:''):
 kind==='hood'?'<path d="M127 300L121 265Q149 254 158 220H242Q251 254 279 265L273 300Z" fill="#000" fill-opacity=".08"/>':'') )+
 (kind==='hood'||kind==='shell'?'<path fill="'+color+'" d="M120 77Q131 15 201 20Q269 15 280 77L200 '+(back?'180':'113')+'Z"/>'+(back?'':'<path d="M144 64Q200 43 256 64L200 104Z" fill="#242422" opacity=".7"/><path d="M174 97L169 169M226 97L231 155" stroke="#eae6da" stroke-width="4"/>'):
 collar?'<path d="M156 56Q200 40 244 56L200 109Z" fill="#171819" opacity=".8"/><path fill="'+color+'" d="M156 53L200 106L138 85ZM244 53L200 106L262 85Z"/>':
 '<path d="M156 57Q200 80 244 57Q200 132 156 57Z" fill="#000" opacity=".45"/><path d="M151 58Q200 143 249 58" stroke-width="6"/>')+
 (short?'<path d="M37 171L93 194M363 171L307 194M105 329Q200 337 295 329"/>':'<path d="M28 295L83 310M372 295L317 310M105 318Q200 325 295 318" stroke-width="5"/>')
 const bottom='<path d="M110 64H290M116 349H182M218 349H285M200 65V148"/>'+(back?'<path d="M130 98H180V137L155 146L130 137ZM270 98H220V137L245 146L270 137Z"/>':'<path d="M151 64L106 118M249 64L294 118M213 65V124L200 136"/><circle cx="200" cy="52" r="5" fill="#594633"/>')+(kind==='jogger'?'<path d="M200 59L175 126M200 59L226 118" stroke="#ddd" stroke-width="3"/>':'')
 return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400">
 <defs><pattern id="fabric" width="${kind==='knit'?16:48}" height="${kind==='knit'?16:48}" patternUnits="userSpaceOnUse"><rect width="48" height="48" fill="${color}"/>${motif}</pattern>
 <linearGradient id="fold"><stop stop-opacity=".26"/><stop offset=".19" stop-color="white" stop-opacity=".12"/><stop offset=".25" stop-opacity=".2"/><stop offset=".37" stop-color="white" stop-opacity=".05"/><stop offset=".66" stop-opacity=".06"/><stop offset=".76" stop-opacity=".27"/><stop offset=".84" stop-color="white" stop-opacity=".12"/><stop offset="1" stop-opacity=".23"/></linearGradient>
 <filter id="shadow" x="-25%" y="-25%" width="150%" height="160%"><feDropShadow dx="2" dy="10" stdDeviation="7" flood-opacity=".23"/></filter></defs>
 <rect width="400" height="400" fill="${bg}"/><g filter="url(#shadow)" transform="rotate(${back?4:-4} 200 200)">
 <path d="${shape}" fill="url(#fabric)"/><path d="${shape}" fill="url(#fold)"/>
 <g fill="none" stroke="#241e19" stroke-opacity=".36" stroke-width="2">${pants?bottom:top}</g>
 </g></svg>`
}
const palette={hitam:'#282b2b',putih:'#f7f5ed',navy:'#25364b',abu:'#9b9c98',coklat:'#76513f',biru:'#46617a',khaki:'#bc9b70',krem:'#e9d3ab',merah:'#9b3740'}
module.exports=dir=>{for(const [slug,design] of Object.entries(designs)){
 for(const [shade,hex] of Object.entries(palette)){
   const [,bg,kind]=design
   const selected=[hex,bg,kind]
   writeFileSync(dir+'/'+slug+'-'+shade+'.svg',draw(selected))
   writeFileSync(dir+'/'+slug+'-back-'+shade+'.svg',draw(selected,true))
 }
 writeFileSync(dir+'/'+slug+'.svg',draw(design))
 writeFileSync(dir+'/'+slug+'-back.svg',draw(design,true))
}}