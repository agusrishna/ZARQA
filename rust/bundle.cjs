const fs=require('node:fs')
const dotenv=require('dotenv')
const demo=process.env.ZARQA_MOCK_FUNCTIONS==='yes'
const envFile=process.env.ZARQA_FIREBASE_ENV_FILE||'../.env.local'
const env=demo?{NEXT_PUBLIC_FIREBASE_PROJECT_ID:'demo-zarqa',NEXT_PUBLIC_FIREBASE_API_KEY:'demo-key'}
  :fs.existsSync(envFile)?dotenv.parse(fs.readFileSync(envFile)):{}
if(!demo && process.env.ZARQA_FIREBASE_ENV_FILE && !fs.existsSync(envFile)){
 throw Error('The selected Firebase environment file does not exist')
}
const config={};
for(const name of ['apiKey','projectId','authDomain','storageBucket','appId']){
 config[name]=env['NEXT_PUBLIC_FIREBASE_'+name.replace(/[A-Z]/g,c=>'_'+c).toUpperCase()]
}
const local=env.NEXT_PUBLIC_USE_EMULATOR!=='false'
if(!local && process.env.ZARQA_LIVE!=='yes')throw Error('Set ZARQA_LIVE=yes to build for live Firebase')
if(!local && (!config.projectId || !config.apiKey))throw Error('Live Firebase configuration is incomplete')
if(!demo && process.env.ZARQA_EXPECTED_FIREBASE_PROJECT &&
   config.projectId!==process.env.ZARQA_EXPECTED_FIREBASE_PROJECT){
 throw Error('The selected Firebase project does not match the expected project')
}
const database=(!demo && env.NEXT_PUBLIC_FIREBASE_DATABASE_ID)||'(default)'
const prefix=(!demo && env.NEXT_PUBLIC_FUNCTIONS_PREFIX)||''
// The project is shared with other apps: live builds may only use the staging database and Functions.
if(!local && config.projectId==='zarqa-erp-system' && (database!=='zarqa-staging' || prefix!=='zarqa-staging')){
 throw Error('Live builds on zarqa-erp-system must use the zarqa-staging database and Functions prefix')
}
if(local){config.apiKey ||= 'demo-key';config.projectId ||= 'zarqa-erp-system'}
const dir=demo?'../.rust-local/e2e/public/pkg':'public/pkg'
require('esbuild').buildSync({entryPoints:['firebase.js'],bundle:true,minify:true,outfile:dir+'/sdk.js',define:{CONFIG:JSON.stringify(config),LOCAL:String(local),DATABASE:JSON.stringify(database),FN_PREFIX:JSON.stringify(prefix),SNAP_KEY:JSON.stringify(env.NEXT_PUBLIC_MIDTRANS_CLIENT_KEY||''),PROD:String(env.NEXT_PUBLIC_MIDTRANS_IS_PRODUCTION==='true')}})
require('node:fs').writeFileSync(dir+'/runtime.json',JSON.stringify({local,project:config.projectId,database}))

if(local)require('./demo-art.cjs')(dir)

// Static release assets are compressed once, without work on each request.
const {gzipSync}=require('node:zlib')
for(const name of ['sdk.js','zarqa.js','zarqa_bg.wasm']){
 const asset=dir+'/'+name
 if(fs.existsSync(asset) && (process.env.ZARQA_RELEASE_BUILD==='yes' || fs.existsSync(asset+'.gz'))){
   fs.writeFileSync(asset+'.gz',gzipSync(fs.readFileSync(asset),{level:9}))
 }
}
