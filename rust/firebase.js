import {submitCheckout} from '../lib/functions/checkout-request'
import {prepareOrderPage,orderPageResult} from '../lib/data/order-page'
import {initializeApp} from 'firebase/app'
import {getAuth,connectAuthEmulator,signInWithEmailAndPassword,createUserWithEmailAndPassword,signOut} from 'firebase/auth'
import {getFirestore,connectFirestoreEmulator,getDoc,getDocs,doc,collection,setDoc,deleteDoc,query,where,runTransaction,onSnapshot} from 'firebase/firestore'
import {getFunctions,connectFunctionsEmulator,httpsCallable} from 'firebase/functions'
const app=initializeApp(CONFIG), auth=getAuth(app), db=getFirestore(app,DATABASE), fn=getFunctions(app,'us-central1')
if(LOCAL){
 connectAuthEmulator(auth,'http://127.0.0.1:9099',{disableWarnings:true})
 connectFirestoreEmulator(db,'127.0.0.1',8080)
 connectFunctionsEmulator(fn,'127.0.0.1',5001)
}
async function syncSession(user) {
 if(!LOCAL)return
 const res=await fetch('/api/session',user?{
   method:'POST',headers:{'content-type':'application/json'},
   body:JSON.stringify({idToken:await user.getIdToken()})
 }:{method:'DELETE'})
 if(!res.ok)throw Error('Sesi tidak tersedia. Silakan masuk lagi.')
}
let onOrderChange
let watchedOrder
let latestOrder
let orderOwner
let orderState
window.watchOrderChanges=callback=>{onOrderChange=callback}

function trackingState(order){
 const shipping=order?.shipping
 return JSON.stringify([order?.status,order?.payment?.status,shipping?.status,
   shipping?.courier,shipping?.courier_service,shipping?.waybill_number,shipping?.provider_status,
   order?.return_request?.status,order?.return_request?.decision_note,order?.return_request?.inspection_note,
   order?.return_request?.resolution_note,
   order?.return_request?.return_shipping?.courier,order?.return_request?.return_shipping?.waybill])
}

function watchOrder(ref,order,user){
 orderOwner=user.uid
 latestOrder=order||{}
 orderState=trackingState(order)
 if(watchedOrder)return
 watchedOrder=onSnapshot(ref,snapshot=>{
   const record=snapshot.data()
   const next=trackingState(record)
   if(next===orderState)return
   orderState=next
   latestOrder=record||{}
   onOrderChange()
 },error=>{
   if(error.code==='permission-denied' || error.code==='unauthenticated'){
     latestOrder={}
     onOrderChange()
   }
 })
}

const shippingStatuses=['paid','processing','shipped']

function listBuyerOrders(uid,{status,after,before}){
 const filters=[where('userId','==',uid)]
 if(status==='shipping')filters.push(where('status','in',shippingStatuses))
 else if(['awaiting_payment','completed','cancelled'].includes(status)){
   filters.push(where('status','==',status))
 }
 return orderPage(filters,{after,before},snapshot=>{
   const order=snapshot.data()
   return {id:snapshot.id,status:order.status,total:order.financials?.total??0,
     firstItem:order.items?.[0]?.name??'',itemCount:order.items?.length??0}
 })
}

async function orderPage(filters,{after,before},summary,collectionName='orders'){
 const page=prepareOrderPage(collection(db,collectionName),filters,{after,before})
 const result=orderPageResult((await getDocs(page.query)).docs,page)
 return {items:result.visible.map(summary),previous:encodeURIComponent(result.previous),
   next:encodeURIComponent(result.next)}
}

async function requireOrderStaff(user){
 const role=user?(await user.getIdTokenResult()).claims.role:null
 if(!['owner','warehouse_manager'].includes(role))throw Error('Khusus staf.')
}

function sellerOrderSummary(snapshot,showAddress=false){
 const record=snapshot.data()
 const shipping=record.shipping||{}
 return {id:snapshot.id,status:record.status,total:record.financials?.total??0,
   payment:{status:record.payment?.status??''},
   shipping:{status:shipping.status??'',provider_status:shipping.provider_status??'',
     waybill_number:shipping.waybill_number??'',courier:shipping.courier??'',
     courier_service:shipping.courier_service??'',
     ...(showAddress?{biteship_order_id:shipping.biteship_order_id??'',address:shipping.address??{},customer_name:shipping.customer_name??'',
       phone:shipping.phone??''}:{})}}
}

window.firebaseRpc=async(op,path,raw)=>{
 const data=JSON.parse(raw)
 await auth.authStateReady()
 const user=auth.currentUser
 switch(op){
 case 'session':
 if(LOCAL && user && location.pathname==='/profile') await syncSession(user)
 return user?{local:LOCAL,uid:user.uid,email:user.email,role:(await user.getIdTokenResult()).claims.role||'customer'}:{}
 case 'login':await signInWithEmailAndPassword(auth,data.email,data.password);await syncSession(auth.currentUser);return
 case 'register':{
 const {user:u}=await createUserWithEmailAndPassword(auth,data.email,data.password)
 await setDoc(doc(db,'users',u.uid),{uid:u.uid,email:u.email,displayName:data.displayName,addresses:[],createdAt:Date.now(),updatedAt:Date.now()});await syncSession(u);return}
 case 'logout':await syncSession(null);return signOut(auth)
 case 'order_snapshot':
   return user && user.uid===orderOwner ? latestOrder : {}
 case 'get':{
 const ref=doc(db,path)
 const order=(await getDoc(ref)).data()
 if(user && onOrderChange && path.startsWith('orders/') && location.pathname.replace(/\/$/,'')==='/'+path){
   watchOrder(ref,order,user)
 }
 return order||{}}

 case 'buyer_orders':
   if(!user)throw Error('Silakan masuk lagi.')
   return listBuyerOrders(user.uid,data)
 case 'staff_returns':
   await requireOrderStaff(user)
   return orderPage([where('status','in',['submitted','approved','return_shipped','received','inspection_review','inspected','refund_drafted'])],
     data,snapshot=>({id:snapshot.id,status:snapshot.get('status')}),'return_requests')
 case 'seller_orders':
   await requireOrderStaff(user)
   return orderPage([],data,snapshot=>sellerOrderSummary(snapshot))
 case 'seller_label_orders':{
   await requireOrderStaff(user)
   const ids=data.orderIds
   if(!Array.isArray(ids) || ids.length<1 || ids.length>20 ||
     !ids.every(id=>typeof id==='string' && /^[A-Za-z0-9_-]{1,128}$/.test(id))){
     throw Error('Pilih 1 sampai 20 pesanan yang valid.')
   }
   const snapshots=await Promise.all([...new Set(ids)].map(id=>getDoc(doc(db,'orders',id))))
   return snapshots.filter(snapshot=>snapshot.exists()).map(snapshot=>sellerOrderSummary(snapshot,true))
 }
 case 'list':{
 const c=collection(db,path)
 const q=data?.mine?query(c,where('userId','==',user.uid)):c
 return (await getDocs(q)).docs.map(d=>({...d.data(),id:d.id}))}
 case 'delete':return deleteDoc(doc(db,path))
 case 'save':return setDoc(doc(db,path),{...data,updatedAt:Date.now()},{merge:true})
 case 'compare':return runTransaction(db,async tx=>{
 const ref=doc(db,path),current=(await tx.get(ref)).data()||{}
 if(JSON.stringify(current[data.key]??[])!==JSON.stringify(data.before)){
 // Firestore map key order may differ from Rust serialization
 const stable=v=>JSON.stringify(v,(_,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.entries(x).sort()):x)
 if(stable(current[data.key]??[])!==stable(data.before))throw Error('Data berubah. Muat ulang halaman.')
 }
 tx.set(ref,{...data.patch,updatedAt:Date.now()},{merge:true})})
 case 'call':{
 const call=httpsCallable(fn,FN_PREFIX?`${FN_PREFIX}-${path}`:path)
 const res=path==='checkout_payment'?await submitCheckout(user.uid,data,call):await call(data)
 return res.data}
 case 'pay':if(SNAP_KEY){
 if(!window.snap)await new Promise((resolve,reject)=>{const s=document.createElement('script');s.src='https://app.'+(PROD?'':'sandbox.')+'midtrans.com/snap/snap.js';s.dataset.clientKey=SNAP_KEY;s.onload=resolve;s.onerror=reject;document.head.append(s)})
 await new Promise(resolve=>window.snap.pay(path,{onSuccess:resolve,onPending:resolve,onError:resolve,onClose:resolve}))
 }return
 case 'print':window.print();return
 default:throw Error('Unknown operation')
 }
}
// A destination or service change invalidates the current checkout quote.
document.addEventListener('change',event=>{
 const input=event.target
 if(input.matches('.checkout-form select[name=address],.checkout-form select[name=rate]')){
   const form=input.form
   form.requestSubmit(form.querySelector('button[value=refresh]'))
 }
})
window.formValues=event=>{
 const form=new FormData(event.target,event.submitter)
 const data=Object.fromEntries(form)
 if(data.op==='bulkLabels')data.orderIds=form.getAll('orderId')
 return JSON.stringify(data)
}
