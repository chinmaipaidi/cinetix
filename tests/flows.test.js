import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { spawn,spawnSync } from 'node:child_process'
import { mkdtemp,rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'

const port=31987
const url='http://127.0.0.1:'+port
let dir,db,server
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms))
before(async()=>{
  dir=await mkdtemp(path.join(tmpdir(),'cinetix-test-'))
  const file=path.join(dir,'test.sqlite')
  const env={...process.env,DB_PATH:file,PORT:String(port),HOST:'127.0.0.1',NODE_ENV:'test',
    DEMO_CUSTOMER_EMAIL:'guest@cinetix.test',DEMO_CUSTOMER_PASSWORD:'GuestCinema2026',
    DEMO_ADMIN_EMAIL:'admin@cinetix.test',DEMO_ADMIN_PASSWORD:'AdminCinema2026'}
  const seed=spawnSync(process.execPath,['backend/seed.js'],{env,encoding:'utf8'})
  assert.equal(seed.status,0,seed.stderr)
  server=spawn(process.execPath,['backend/server.js'],{env,stdio:'ignore'})
  db=new DatabaseSync(file)
  for(let i=0;i<60;i++){
    try{if((await fetch(url+'/api/locations')).ok)return}catch{}
    await delay(100)
  }
  assert.fail('Test server never became ready')
})
after(async()=>{
  if(server){
    const exited=new Promise(resolve=>server.once('exit',resolve))
    if(server.exitCode===null){server.kill();await exited}
  }
  db?.close()
  if(dir)await rm(dir,{recursive:true,force:true})
})
class BrowserSession {
  cookie=''
  csrf=''
  async request(endpoint,method='GET',payload,expected=200){
    const headers={cookie:this.cookie,'X-CSRF-Token':this.csrf}
    if(payload&&!(payload instanceof FormData)) headers['Content-Type']='application/json'
    const response=await fetch(url+endpoint,{method,headers,redirect:'manual',
      body:payload instanceof FormData?payload:payload?JSON.stringify(payload):undefined})
    const cookie=response.headers.get('set-cookie')
    if(cookie)this.cookie=cookie.split(';',1)[0]
    const type=response.headers.get('content-type')||''
    const data=type.includes('json')?await response.json():Buffer.from(await response.arrayBuffer())
    assert.equal(response.status,expected,endpoint+' '+JSON.stringify(data).slice(0,400))
    if(data.csrf)this.csrf=data.csrf
    return data
  }
}
const api=(client,key,...args)=>client.request('/api'+key,...args)
const future=()=>Date.now()+8*3600000
const login=async(role)=>{
  const client=new BrowserSession()
  await api(client,'/auth/me')
  await api(client,'/auth/login','POST',{
    email:role==='admin'?'admin@cinetix.test':'guest@cinetix.test',
    password:role==='admin'?'AdminCinema2026':'GuestCinema2026'})
  return client
}
const register=async email=>{
  const client=new BrowserSession()
  await api(client,'/auth/me')
  await api(client,'/auth/register','POST',{name:'Test Customer',email,password:'CustomerTest123',confirm:'CustomerTest123'},200)
  return client
}
const payment=(client,id,outcome,key=crypto.randomUUID())=>api(client,'/bookings/'+id+'/payment','POST',{method:'UPI',outcome,key})
const hold=(client,id,seats,expected=200)=>api(client,'/shows/'+id+'/hold','PUT',{seats},expected)

test('accounts, access control, CSRF and persistent sessions',async()=>{
  const anonymous=new BrowserSession()
  await api(anonymous,'/bookings','GET',null,401)
  const customer=await register('registered@test.example')
  const duplicate=new BrowserSession()
  await api(duplicate,'/auth/me')
  await api(duplicate,'/auth/register','POST',{name:'Test Customer',email:'registered@test.example',password:'CustomerTest123',confirm:'CustomerTest123'},409)
  assert.equal((await api(customer,'/auth/me')).user.role,'customer')
  await customer.request('/admin/dashboard','GET',null,302)
  await api(customer,'/admin/dashboard','GET',null,403)
  const token=customer.csrf
  customer.csrf=''
  await api(customer,'/auth/logout','POST',null,403)
  customer.csrf=token
  await api(customer,'/auth/profile','PUT',{name:'Updated Name',email:'registered@test.example'})
  assert.equal((await api(customer,'/auth/me')).user.name,'Updated Name')
  await api(customer,'/auth/logout','POST')
  await api(customer,'/bookings','GET',null,401)
  await api(customer,'/auth/me')
  await api(customer,'/auth/login','POST',{email:'registered@test.example',password:'CustomerTest123'})
  assert.ok(db.prepare('SELECT count(*) n FROM sessions').get().n>0)
})
test('movie and theatre search, locations, catalog filters and distance order',async()=>{
  const guest=new BrowserSession()
  const movies=await api(guest,'/movies')
  assert.equal(movies.length,12)
  assert.equal((await api(guest,'/movies?q=meridian')).length,1)
  assert.ok((await api(guest,'/movies?genre=Drama&language=Hindi')).every(m=>m.genre==='Drama'&&m.language==='Hindi'))
  assert.ok((await api(guest,'/movies/'+movies[0].id)).shows.length)
  for(const location of ['Hyderabad','Jubilee Hills','500033']){
    const list=await api(guest,'/theatres?location='+encodeURIComponent(location))
    assert.equal(list.length,1)
    assert.equal(list[0].city,'Hyderabad')
  }
  const telugu=await api(guest,'/theatres?language=telugu&location=Hyderabad')
  assert.equal(telugu.length,1)
  assert.ok(telugu[0].shows.length>0)
  assert.ok(telugu[0].shows.every(show=>show.language==='Telugu'))
  const first=telugu[0].shows[0]
  const ist=new Date(first.starts+19800000).toISOString()
  const filters=new URLSearchParams({language:'telugu',movie:first.title,price:String(first.low/100),date:ist.slice(0,10),time:ist.slice(11,16)})
  const theatre=await api(guest,'/theatres/'+telugu[0].id+'?'+filters)
  assert.ok(theatre.shows.some(show=>show.id===first.id))
  assert.ok(theatre.shows.every(show=>show.language==='Telugu'&&show.title===first.title&&show.low<=first.low))
  assert.deepEqual(await api(guest,'/theatres?price=0'),[])
  const ranked=await api(guest,'/theatres?lat=17.432&lon=78.405')
  assert.equal(ranked[0].city,'Hyderabad')
  assert.deepEqual(ranked.map(t=>t.distance),ranked.map(t=>t.distance).sort((a,b)=>a-b))
})
test('admin movie images and archive, theatre and screen creation, layout and show isolation',async()=>{
  const staff=await login('admin')
  const guest=new BrowserSession()
  const movie={title:'Test Cut',description:'A film for running the automated tests.',genre:'Drama',language:'English',duration:92,certification:'U',
    rating:8,release_date:'2026-01-01',director:'Test director',cast:'Test cast',status:'now'}
  const payload=()=>{const data=new FormData()
    data.append('image',new Blob([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+rmVQAAAAASUVORK5CYII=','base64')],{type:'image/png'}),'poster.png')
    return data
  }
  movie.poster=(await api(staff,'/admin/image','POST',payload(),201)).path
  const movieId=(await api(staff,'/admin/movies','POST',movie,201)).id
  const old=movie.poster
  movie.poster=(await api(staff,'/admin/image','POST',payload(),201)).path
  assert.notEqual(movie.poster,old)
  movie.title='Final Cut'
  await api(staff,'/admin/movies/'+movieId,'PUT',movie)
  assert.equal((await api(guest,'/movies/'+movieId)).poster,movie.poster)
  await guest.request(movie.poster)
  const theatreId=(await api(staff,'/admin/theatres','POST',{name:'Test Theatre',address:'1 Test Street',city:'Hyderabad',area:'Test Ward',
    pin:'500001',state:'Telangana',lat:17.4,lon:78.5,facilities:'Step-free entry',archived:0},201)).id
  const screenId=(await api(staff,'/admin/screens','POST',{theatre_id:theatreId,name:'Test Screen',number:1},201)).id
  assert.equal((await api(guest,'/theatres?location=Test%20Ward'))[0].id,theatreId)
  const seats=[{label:'A1',row:'A',x:0,y:0,category:'VIP',price:35000,accessible:true},{label:'A2',row:'A',x:2,y:0,category:'Regular',price:18000}]
  await api(staff,'/admin/screens/'+screenId+'/layout','PUT',{seats})
  const show={screen_id:screenId,movie_id:movieId,starts:future(),language:'English',prices:{VIP:40000}}
  const showId=(await api(staff,'/admin/shows','POST',show,201)).id
  await api(staff,'/admin/shows','POST',show,409)
  const view=await api(guest,'/shows/'+showId)
  assert.deepEqual(view.seats.map(s=>[s.label,s.x,s.price,s.accessible]),[['A1',0,40000,1],['A2',2,18000,0]])
  await api(staff,'/admin/screens/'+screenId+'/layout','PUT',{seats:[seats[1]]})
  assert.equal((await api(guest,'/shows/'+showId)).seats.length,2)
  const one=view.seats[0].id
  await api(staff,'/admin/shows/'+showId+'/seats','PUT',{ids:[one],action:'block'})
  assert.equal((await api(guest,'/shows/'+showId)).seats[0].state,'blocked')
  await api(staff,'/admin/shows/'+showId+'/seats','PUT',{ids:[one],action:'unblock'})
  assert.equal((await api(guest,'/shows/'+showId)).seats[0].state,'available')
  await api(staff,'/admin/shows/'+showId+'/cancel','POST')
  await api(staff,'/admin/movies/'+movieId,'DELETE')
  await api(guest,'/movies/'+movieId,'GET',null,404)
})
test('concurrent holds, expiry, retries, duplicate payments, tickets, check-in and cancellation',async()=>{
  const a=await register('hold-a@test.example')
  const b=await register('hold-b@test.example')
  const staff=await login('admin')
  const show=db.prepare("SELECT id FROM shows WHERE starts>? ORDER BY starts LIMIT 1").get(Date.now()+86400000).id
  const view=await api(a,'/shows/'+show)
  const [one,two,three]=view.seats.filter(s=>s.state==='available').map(s=>s.id)
  const sessionHeaders=client=>({cookie:client.cookie,'X-CSRF-Token':client.csrf,'Content-Type':'application/json'})
  const response=await Promise.all([a,b].map(client=>fetch(url+'/api/shows/'+show+'/hold',{
    method:'PUT',headers:sessionHeaders(client),body:JSON.stringify({seats:[one]})})))
  assert.deepEqual(response.map(r=>r.status).sort(),[200,409])
  const winner=response[0].ok?a:b
  const other=winner===a?b:a
  const first=(await response.find(r=>r.ok).json()).booking
  const changed=(await hold(winner,show,[one,two])).booking
  assert.equal(changed.expires,first.expires)
  await api(staff,'/admin/shows/'+show+'/seats','PUT',{ids:[one],action:'block'},409)
  db.prepare('UPDATE bookings SET expires=? WHERE id=?').run(Date.now()-1,first.id)
  assert.equal((await api(other,'/shows/'+show)).seats.find(s=>s.id===one).state,'available')
  await api(winner,'/bookings/'+first.id+'/payment','POST',{method:'UPI',outcome:'successful',key:crypto.randomUUID()},409)
  const reservation=(await hold(other,show,[one,two,three])).booking
  const failed=await payment(other,reservation.id,'failed')
  assert.equal(failed.booking.status,'pending')
  const key=crypto.randomUUID()
  const [paid,replayed]=await Promise.all([payment(other,reservation.id,'successful',key),payment(other,reservation.id,'successful',key)])
  assert.equal(paid.booking.status,'confirmed')
  assert.equal(replayed.booking.seats.length,3)
  assert.equal(paid.booking.payments.filter(p=>p.status==='successful').length,1)
  const ticketIds=paid.booking.seats.map(s=>s.ticket)
  assert.equal(new Set(ticketIds).size,3)
  for(const ticket of ticketIds){
    const qr=await api(other,'/bookings/'+reservation.id+'/qr?ticket='+ticket)
    assert.equal(qr.subarray(1,4).toString(),'PNG')
  }
  const pdf=await api(other,'/bookings/'+reservation.id+'/pdf')
  assert.equal(pdf.subarray(0,4).toString(),'%PDF')
  await api(winner,'/bookings/'+reservation.id,'GET',null,404)
  assert.ok((await api(other,'/bookings')).some(b=>b.id===reservation.id))
  const inspected=(await api(staff,'/admin/shows/'+show+'/seats')).find(s=>s.id===one)
  assert.equal(inspected.booking,reservation.id)
  await api(staff,'/admin/shows/'+show+'/seats','PUT',{ids:[one],action:'unblock'},409)
  assert.equal((await api(staff,'/admin/verify','POST',{show,code:'not-a-ticket'})).result,'Invalid ticket')
  const wrongShow=db.prepare('SELECT id FROM shows WHERE id<>? LIMIT 1').get(show).id
  assert.equal((await api(staff,'/admin/verify','POST',{show:wrongShow,code:ticketIds[0]})).result,'Wrong show')
  const separate=db.prepare("SELECT id FROM shows WHERE id<>? AND starts>? ORDER BY starts DESC LIMIT 1").get(show,Date.now()).id
  const separateSeat=(await api(winner,'/shows/'+separate)).seats.find(s=>s.state==='available').id
  const toCancel=(await hold(winner,separate,[separateSeat])).booking
  const cancelledTicket=(await payment(winner,toCancel.id,'successful')).booking.seats[0].ticket
  await api(winner,'/bookings/'+toCancel.id+'/cancel','POST')
  await api(winner,'/bookings/'+toCancel.id+'/pdf','GET',null,410)
  await api(winner,'/bookings/'+toCancel.id+'/pdf?ticket='+cancelledTicket,'GET',null,410)
  await api(winner,'/bookings/'+toCancel.id+'/qr?ticket='+cancelledTicket,'GET',null,410)
  const history=await api(winner,'/bookings/'+toCancel.id)
  assert.equal(history.payments[0].status,'refunded')
  assert.equal(history.seats[0].void,1)
  assert.equal((await api(winner,'/shows/'+separate)).seats.find(s=>s.id===separateSeat).state,'available')
  assert.equal((await api(staff,'/admin/verify','POST',{show:separate,code:cancelledTicket})).result,'Cancelled ticket')
  db.prepare('UPDATE shows SET starts=? WHERE id=?').run(Date.now()+10*60000,show)
  const checks=await Promise.all([1,2].map(()=>api(staff,'/admin/verify','POST',{show,code:ticketIds[0]})))
  assert.deepEqual(checks.map(c=>c.result).sort(),['Ticket already used','Ticket valid'])
  assert.equal(checks.find(c=>c.valid).seat,paid.booking.seats[0].label)
  await api(other,'/bookings/'+reservation.id+'/cancel','POST',null,409)
})
