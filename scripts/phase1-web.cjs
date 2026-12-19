// Isolate Next from the working app and run its production build in release checks.
const next = require('next')
const { createServer } = require('node:http')
const { spawn } = require('node:child_process')

if(process.env.GCLOUD_PROJECT !== 'demo-zarqa') throw Error('Demo project required')
const release=process.env.ZARQA_RELEASE_BUILD==='yes'
const host='127.0.0.1'
const port=3101

async function start(){
  const app=next({dev:!release,dir:process.cwd(),webpack:true,hostname:host,port})
  await app.prepare()
  createServer(app.getRequestHandler()).listen(port,host,()=>process.send('ready'))
}

async function main(){
  if(release){
    await new Promise((resolve,reject)=>{
      const build=spawn(process.execPath,[require.resolve('next/dist/bin/next'),'build','--webpack'],{stdio:'inherit'})
      build.once('error',reject)
      build.once('exit',code=>code===0?resolve():reject(Error('Next release build failed')))
    })
  }
  await start()
}
main().catch(error=>{console.error(error);process.exit(1)})
