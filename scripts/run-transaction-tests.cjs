const assert=require('node:assert/strict')
const {execFileSync}=require('node:child_process')
const {resolve,join}=require('node:path')
assert.equal(process.env.GCLOUD_PROJECT,'demo-zarqa')
assert.equal(process.env.FIRESTORE_EMULATOR_HOST,'127.0.0.1:8080')
const demo=resolve(__dirname,'../.rust-local/e2e/functions')
const tests=resolve(__dirname,'../functions/tests')
execFileSync(join(demo,'venv/Scripts/python.exe'),['-m','pytest','-q','-p','no:cacheprovider',tests],{
  cwd:demo,stdio:'inherit',env:{...process.env,ZARQA_CHECKOUT_TIMINGS:'false'}
})
