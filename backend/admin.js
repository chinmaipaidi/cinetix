import { Router } from 'express'
import fs from 'node:fs'
import multer from 'multer'
import { all,get,run,ref,settings,transaction,requireValue,expire,seatMap,schedule,snapshot } from './db.js'
import { bookingDetails,cancelBooking } from './booking.js'

export const admin = Router()
export const staff = (req,res,next) => req.session.user?.role==='admin'
  ? next() : res.status(403).json({error:'Administrator access required.'})
admin.use(staff)
const definitions = {
  movies: {text:['title','description','genre','language','certification','director','cast'],optional:['trailer','poster','backdrop'],numbers:{duration:[1,900],rating:[0,10]},status:['now','soon','archived']},
  theatres: {text:['name','address','city','area','pin','state','facilities'],optional:['contact','image'],numbers:{lat:[-90,90],lon:[-180,180],archived:[0,1]}},
  screens: {text:['name'],optional:[],numbers:{theatre_id:[1,100000000],number:[1,999]}}
}
const safeImage = value => /^\/art\/[a-z]+\.jpg$/.test(value) || /^\/uploads\/[A-Z0-9-]+\.(jpg|png|webp)$/.test(value) || /^https:\/\/images\.unsplash\.com\/[\w?&=./%-]+$/.test(value)
const cleanText = (value,key,optional=false) => {
  requireValue(typeof value==='string' && (optional || value.trim()) && value.length<=(key==='description'?5000:600),'Enter a valid '+key+'.')
  return value.trim()
}
const number = (value,min,max,key) => {
  requireValue(typeof value==='number'&&Number.isFinite(value)&&value>=min&&value<=max,'Enter a valid '+key+'.')
  return value
}
function saveEntity(table,body,id) {
  const rule=definitions[table]
  let values=Object.fromEntries([...rule.text,...rule.optional].map(key=>[key,cleanText(body[key]??'',key,rule.optional.includes(key))]))
  for (const [key,[min,max]] of Object.entries(rule.numbers)) values[key]=number(body[key],min,max,key)
  for (const key of ['image','poster','backdrop']) if (values[key]) requireValue(safeImage(values[key]),'Upload a supported image.')
  if (table==='movies') {
    requireValue(rule.status.includes(body.status),'Choose a movie status.')
    requireValue(/^\d{4}-\d\d-\d\d$/.test(body.release_date)&&Number.isFinite(Date.parse(body.release_date)),'Enter a valid release date.')
    requireValue(!values.trailer||/^https:\/\/[a-z0-9.-]+(?:[/?#].*)?$/i.test(values.trailer),'Enter an HTTPS trailer URL.')
    values={...values,status:body.status,release_date:body.release_date}
    if(id && body.status==='archived') requireValue(!get("SELECT id FROM shows WHERE movie_id=? AND starts>? AND status='scheduled'",id,Date.now()),'Cancel upcoming shows before archiving.',409)
  }
  if (table==='theatres' && id && values.archived) requireValue(!get("SELECT sh.id FROM shows sh JOIN screens sc ON sc.id=sh.screen_id WHERE sc.theatre_id=? AND sh.starts>? AND sh.status='scheduled'",id,Date.now()),'Cancel upcoming shows before archiving.',409)
  if (table==='screens') {
    requireValue(get('SELECT id FROM theatres WHERE id=?',values.theatre_id),'Choose an existing theatre.')
    const old=id&&get('SELECT * FROM screens WHERE id=?',id)
    if (old && old.theatre_id!==values.theatre_id) requireValue(!get('SELECT id FROM shows WHERE screen_id=?',id),'A scheduled screen cannot change theatre.',409)
  }
  const keys=Object.keys(values).map(key=>'"'+key+'"')
  if (id) {
    requireValue(get('SELECT id FROM '+table+' WHERE id=?',id),'Record not found.',404)
    run('UPDATE '+table+' SET '+keys.map(key=>key+'=?').join(',')+' WHERE id=?',...Object.values(values),id)
    return Number(id)
  }
  return Number(run('INSERT INTO '+table+'('+keys.join(',')+') VALUES('+keys.map(()=>'?').join(',')+')',...Object.values(values)).lastInsertRowid)
}

for (const table of Object.keys(definitions)) {
  admin.get('/'+table,(req,res)=>res.json(all('SELECT * FROM '+table+' ORDER BY id DESC')))
  admin.post('/'+table,(req,res)=>res.status(201).json({id:transaction(()=>saveEntity(table,req.body))}))
  admin.put('/'+table+'/:id',(req,res)=>res.json({id:transaction(()=>saveEntity(table,req.body,req.params.id))}))
}
admin.delete('/movies/:id',(req,res)=>{
  transaction(()=>{
    const id=req.params.id
    requireValue(get('SELECT id FROM movies WHERE id=?',id),'Movie not found.',404)
    const history=get('SELECT s.id FROM shows s WHERE s.movie_id=? AND (EXISTS(SELECT 1 FROM bookings b WHERE b.show_id=s.id) OR EXISTS(SELECT 1 FROM activity a WHERE a.show_id=s.id) OR EXISTS(SELECT 1 FROM checkins c WHERE c.show_id=s.id)) LIMIT 1',id)
    if (history) {
      requireValue(!get("SELECT id FROM shows WHERE movie_id=? AND starts>? AND status='scheduled'",id,Date.now()),'Cancel upcoming shows before archiving.',409)
      run("UPDATE movies SET status='archived' WHERE id=?",id)
    } else run('DELETE FROM movies WHERE id=?',id)
  })
  res.json({ok:true})
})
admin.delete('/theatres/:id',(req,res)=>{
  requireValue(!get(`SELECT sh.id FROM shows sh JOIN screens sc ON sc.id=sh.screen_id
    WHERE sc.theatre_id=? AND sh.starts>? AND sh.status='scheduled'`,req.params.id,Date.now()),'Cancel upcoming shows before archiving.',409)
  run('UPDATE theatres SET archived=1 WHERE id=?',req.params.id)
  res.json({ok:true})
})
const upload=multer({storage:multer.memoryStorage(),limits:{fileSize:6*1024*1024,files:1}})
admin.post('/image',upload.single('image'),(req,res)=>{
  const file=req.file?.buffer
  requireValue(file?.length>=12,'Choose a JPEG, PNG or WebP image.')
  const ext=file.subarray(0,3).equals(Buffer.from([255,216,255]))?'jpg':
    file.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))?'png':
    file.toString('ascii',0,4)==='RIFF'&&file.toString('ascii',8,12)==='WEBP'?'webp':''
  requireValue(ext,'Choose a JPEG, PNG or WebP image.')
  const name=ref('IMG-')+'.'+ext
  fs.mkdirSync('uploads',{recursive:true})
  fs.writeFileSync('uploads/'+name,file,{flag:'wx'})
  res.status(201).json({path:'/uploads/'+name})
})

const categories=['Regular','Premium','VIP','Recliner']
admin.get('/screens/:id/layout',(req,res)=>res.json(all('SELECT * FROM seats WHERE screen_id=? AND active=1 ORDER BY y,x',req.params.id)))
admin.put('/screens/:id/layout',(req,res)=>{
  const id=req.params.id
  requireValue(get('SELECT id FROM screens WHERE id=?',id),'Screen not found.',404)
  const seats=req.body.seats
  requireValue(Array.isArray(seats)&&seats.length>0&&seats.length<=1000,'Provide between 1 and 1000 seats.')
  const labels=new Set()
  const positions=new Set()
  for (const seat of seats) {
    requireValue(typeof seat.row==='string'&&/^[A-Z]{1,3}$/.test(seat.row)&&typeof seat.label==='string'
      && /^[A-Z]{1,3}[1-9][0-9]{0,2}$/.test(seat.label) && seat.label.startsWith(seat.row)
      && Number.isInteger(seat.x)&&seat.x>=0&&seat.x<80&&Number.isInteger(seat.y)&&seat.y>=0&&seat.y<80
      && Number.isInteger(seat.price)&&seat.price>=0&&seat.price<=500000&&categories.includes(seat.category),'Invalid seat layout.')
    const position=seat.x+','+seat.y
    requireValue(!labels.has(seat.label)&&!positions.has(position),'Use unique seat labels and positions.')
    labels.add(seat.label)
    positions.add(position)
  }
  transaction(()=>{
    run('UPDATE seats SET active=0 WHERE screen_id=?',id)
    for (const s of seats) run(`INSERT INTO seats(screen_id,label,row,x,y,category,price,accessible) VALUES(?,?,?,?,?,?,?,?)
      ON CONFLICT(screen_id,label) DO UPDATE SET row=excluded.row,x=excluded.x,y=excluded.y,
      category=excluded.category,price=excluded.price,accessible=excluded.accessible,active=1`,id,s.label,s.row,s.x,s.y,s.category,s.price,+!!s.accessible)
  })
  res.json({ok:true})
})
admin.get('/shows',(req,res)=>res.json(all(schedule+' ORDER BY sh.starts DESC LIMIT 1000').map(row=>{
  const seats=seatMap(row.id)
  return {...row,capacity:seats.length,available:seats.filter(seat=>seat.state==='available').length,
    booked:seats.filter(seat=>seat.state==='booked').length,locked:seats.filter(seat=>seat.state==='locked').length,
    blocked:seats.filter(seat=>['blocked','maintenance'].includes(seat.state)).length}
})))
function saveShow(body,id) {
  expire()
  const {movie_id,screen_id,starts,language,prices={}}=body
  const movie=get("SELECT * FROM movies WHERE id=? AND status!='archived'",movie_id??0)
  requireValue(movie&&get('SELECT id FROM seats WHERE screen_id=? AND active=1',screen_id??0),'Choose a movie and a screen with a saved layout.')
  requireValue(Number.isSafeInteger(starts)&&starts>Date.now(),'Pick a future start time.')
  const ends=starts+(movie.duration+20)*60000
  requireValue(!get("SELECT id FROM shows WHERE screen_id=? AND id!=? AND status='scheduled' AND starts<? AND ends>?",screen_id,id||0,ends,starts),'Screen schedule overlaps another show.',409)
  for (const [key,val] of Object.entries(prices)) requireValue(categories.includes(key)&&Number.isInteger(val)&&val>=0&&val<=500000,'Invalid ticket price.')
  if (id) {
    requireValue(get("SELECT id FROM shows WHERE id=? AND status='scheduled'",id),'Show not found.',404)
    requireValue(!get('SELECT id FROM bookings WHERE show_id=?',id),'This show has booking history. Cancel it to reschedule.',409)
    run('UPDATE shows SET movie_id=?,screen_id=?,starts=?,ends=?,language=? WHERE id=?',movie_id,screen_id,starts,ends,cleanText(language,'language'),id)
    run('DELETE FROM show_seats WHERE show_id=?',id)
  } else id=Number(run('INSERT INTO shows(movie_id,screen_id,starts,ends,language) VALUES(?,?,?,?,?)',movie_id,screen_id,starts,ends,cleanText(language,'language')).lastInsertRowid)
  snapshot(id,screen_id,prices)
  return id
}
admin.post('/shows',(req,res)=>res.status(201).json({id:transaction(()=>saveShow(req.body))}))
admin.put('/shows/:id',(req,res)=>res.json({id:transaction(()=>saveShow(req.body,req.params.id))}))
admin.post('/shows/:id/cancel',(req,res)=>{
  transaction(()=>{
    const id=req.params.id
    requireValue(get("SELECT id FROM shows WHERE id=? AND status='scheduled' AND starts>?",id,Date.now()),'Only an upcoming show can be cancelled.',409)
    for (const b of all("SELECT id FROM bookings WHERE show_id=? AND status IN ('pending','confirmed')",id)) cancelBooking(bookingDetails(b.id),true)
    run("UPDATE shows SET status='cancelled' WHERE id=?",id)
  })
  res.json({ok:true})
})
admin.get('/shows/:id/seats',(req,res)=>res.json(seatMap(req.params.id,0,true)))
admin.put('/shows/:id/seats',(req,res)=>{
  const {ids,action}=req.body
  requireValue(Array.isArray(ids)&&ids.length&&ids.every(Number.isInteger)&&['block','unblock','maintenance','restore'].includes(action),'Choose seats and an availability action.')
  transaction(()=>{
    expire()
    const map=seatMap(req.params.id,0,true)
    for (const id of new Set(ids)) {
      const seat=map.find(s=>s.id===id)
      requireValue(seat,'Seat not found.',404)
      const expected={block:['available'],unblock:['blocked'],maintenance:['available','blocked'],restore:['maintenance']}[action]
      requireValue(expected.includes(seat.state),'Seat '+seat.label+' cannot be changed from '+seat.state+'.',409)
      if (['maintenance','restore'].includes(action)) {
        if (action==='maintenance') requireValue(!get(`SELECT bs.booking_id FROM booking_seats bs JOIN show_seats ss ON ss.id=bs.show_seat_id
          JOIN shows sh ON sh.id=ss.show_id WHERE ss.seat_id=? AND bs.active=1 AND sh.starts>?`,seat.seat_id,Date.now()),'Seat has an active claim in another upcoming show.',409)
        run('UPDATE seats SET maintenance=? WHERE id=?',+(action==='maintenance'),seat.seat_id)
      } else run('UPDATE show_seats SET blocked=? WHERE id=?',+(action==='block'),id)
      run('INSERT INTO activity(admin_id,show_id,action,details,created) VALUES(?,?,?,?,?)',
        req.session.user.id,req.params.id,action,seat.label+' ('+seat.state+')',Date.now())
    }
  })
  res.json({ok:true})
})
admin.get('/bookings',(req,res)=>res.json(all('SELECT id FROM bookings ORDER BY created DESC LIMIT 500').map(row=>bookingDetails(row.id))))
admin.get('/bookings/:id',(req,res)=>res.json(bookingDetails(req.params.id)))
admin.post('/bookings/:id/cancel',(req,res)=>{
  transaction(()=>cancelBooking(bookingDetails(req.params.id)))
  res.json({ok:true})
})
admin.get('/payments',(req,res)=>res.json(all(`SELECT p.*,u.name AS customer FROM payments p JOIN bookings b ON b.id=p.booking_id
  JOIN users u ON u.id=b.user_id ORDER BY p.created DESC LIMIT 500`)))
const history=`SELECT c.*, m.title,t.name AS theatre,sc.name AS screen,sh.starts,
  u.name AS staff,tk.booking_id,ss.label FROM checkins c JOIN users u ON u.id=c.admin_id
  JOIN shows sh ON sh.id=c.show_id JOIN movies m ON m.id=sh.movie_id JOIN screens sc ON sc.id=sh.screen_id
  JOIN theatres t ON t.id=sc.theatre_id LEFT JOIN tickets tk ON tk.id=c.ticket_id LEFT JOIN show_seats ss ON ss.id=tk.show_seat_id`
admin.get('/check-ins',(req,res)=>res.json(all(history+' ORDER BY c.created DESC LIMIT 500')))
admin.post('/verify',(req,res)=>{
  const {show,code}=req.body
  requireValue(typeof code==='string'&&code.trim()&&code.length<=128,'Enter a ticket token or ticket ID.')
  res.json(transaction(()=>{
    const scope=get(schedule+' WHERE sh.id=?',show??0)
    requireValue(scope,'Select a show.')
    const ticket=get(`SELECT tk.*,b.show_id,b.status,ss.label,ss.category,p.status AS payment FROM tickets tk
      JOIN bookings b ON b.id=tk.booking_id JOIN show_seats ss ON ss.id=tk.show_seat_id
      LEFT JOIN payments p ON p.booking_id=b.id AND p.status='successful' WHERE tk.token=? OR tk.id=?`,code.trim(),code.trim())
    const now=Date.now()
    const {admissionBefore,admissionAfter}=settings()
    let result='Ticket valid'
    if (!ticket) result='Invalid ticket'
    else if(ticket.void||ticket.status==='cancelled') result='Cancelled ticket'
    else if(ticket.show_id!==scope.id) result='Wrong show'
    else if(ticket.checked) result='Ticket already used'
    else if(ticket.payment!=='successful'||ticket.status!=='confirmed') result='Payment unconfirmed'
    else if(now<scope.starts-admissionBefore*60000) result='Admission has not opened'
    else if(now>scope.starts+admissionAfter*60000) result='Ticket expired'
    else run('UPDATE tickets SET checked=? WHERE id=? AND checked IS NULL',now,ticket.id)
    run('INSERT INTO checkins(ticket_id,show_id,admin_id,created,result) VALUES(?,?,?,?,?)',ticket?.id??null,scope.id,req.session.user.id,now,result)
    return {valid:result==='Ticket valid',result,ticket:ticket?.id,booking:ticket?.booking_id,seat:ticket?.label,category:ticket?.category,
      checked:ticket?.checked??(result==='Ticket valid'?now:null),title:scope.title,theatre:scope.theatre,screen:scope.screen,starts:scope.starts}
  }))
})
admin.get('/settings',(req,res)=>res.json(settings()))
admin.put('/settings',(req,res)=>{
  const bounds={maxSeats:[1,20],fee:[0,100000],cancelMinutes:[0,14400],admissionBefore:[0,720],admissionAfter:[0,720]}
  transaction(()=>{
    for(const [key,[min,max]] of Object.entries(bounds)){
      requireValue(Number.isInteger(req.body[key]),'Settings require whole numbers.')
      run('UPDATE settings SET value=? WHERE key=?',number(req.body[key],min,max,key),key)
    }
  })
  res.json(settings())
})
admin.get('/dashboard',(req,res)=>{
  const theatre=Number(req.query.theatre)||0
  const filterDate=typeof req.query.date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(req.query.date)?Date.parse(req.query.date+'T00:00:00+05:30')||0:0
  const scoped=all(schedule+' WHERE (?=0 OR t.id=?) AND (?=0 OR (sh.starts>=? AND sh.starts<?)) ORDER BY sh.starts',
    theatre,theatre,filterDate,filterDate,filterDate+86400000)
  const included=new Set(scoped.map(show=>show.id))
  const active=scoped.filter(show=>show.status==='scheduled'&&show.starts>Date.now())
  const upcoming=active.slice(0,10)
  const bookings=all('SELECT id,show_id,status FROM bookings ORDER BY created DESC').filter(row=>included.has(row.show_id))
  const bookingIds=new Set(bookings.map(row=>row.id))
  const confirmed=bookings.filter(row=>row.status==='confirmed')
  const tickets=all('SELECT booking_id,checked FROM tickets').filter(row=>bookingIds.has(row.booking_id))
  const stats={
    Movies:get("SELECT count(*) n FROM movies WHERE status!='archived'").n,
    Theatres:get('SELECT count(*) n FROM theatres WHERE archived=0').n,
    Screens:get('SELECT count(*) n FROM screens').n,
    Shows:active.length,
    Bookings:confirmed.length,
    Tickets:tickets.length,
    'Checked in':tickets.filter(row=>row.checked).length,
    Revenue:all("SELECT booking_id,amount FROM payments WHERE status='successful'").filter(row=>bookingIds.has(row.booking_id)).reduce((sum,row)=>sum+row.amount,0)
  }
  const counts=active.flatMap(show=>seatMap(show.id))
  for(const state of ['available','booked','blocked','locked','maintenance']) stats[state]=counts.filter(seat=>seat.state===state).length
  res.json({stats,upcoming,bookings:confirmed.slice(0,8).map(row=>bookingDetails(row.id)),
    activity:all('SELECT * FROM activity ORDER BY created DESC').filter(row=>included.has(row.show_id)).slice(0,8),
    checkins:all(history+' ORDER BY c.created DESC').filter(row=>included.has(row.show_id)).slice(0,8)})
})
