import express from 'express'
import session from 'express-session'
import bcrypt from 'bcryptjs'
import { randomBytes, timingSafeEqual } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { all,get,run,transaction,requireValue,expire,seatMap,schedule,publicShows,settings } from './db.js'
import { admin } from './admin.js'
import { booking,customer } from './booking.js'

const production=process.env.NODE_ENV==='production'
const secret=process.env.SESSION_SECRET
if(production&&(!secret||secret.length<32||secret.startsWith('replace-with'))) throw new Error('Set a strong SESSION_SECRET.')
const maxAge=7*86400000
class SqliteSessions extends session.Store {
  get(id,callback) {
    try {
      const row=get('SELECT data FROM sessions WHERE sid=? AND expires>?',id,Date.now())
      callback(null,row?JSON.parse(row.data):null)
    } catch(error){callback(error)}
  }
  set(id,value,callback) {
    try {
      run('DELETE FROM sessions WHERE expires<=?',Date.now())
      run('INSERT INTO sessions VALUES(?,?,?) ON CONFLICT(sid) DO UPDATE SET data=excluded.data, expires=excluded.expires',
        id,JSON.stringify(value),value.cookie.expires?+new Date(value.cookie.expires):Date.now()+maxAge)
      callback?.()
    } catch(error){callback?.(error)}
  }
  destroy(id,callback) {
    try {run('DELETE FROM sessions WHERE sid=?',id);callback?.()}
    catch(error){callback?.(error)}
  }
}
const app=express()
if(production&&process.env.RENDER==='true') app.set('trust proxy',1)
app.disable('x-powered-by')
app.use((req,res,next)=>{
  res.set({'X-Content-Type-Options':'nosniff','Referrer-Policy':'same-origin','X-Frame-Options':'DENY',
    'Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' https://images.unsplash.com blob: data:; media-src 'self' blob:; object-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'"})
  next()
})
app.use('/api',express.json({limit:'400kb'}))
app.use(session({name:'cinetix.sid',store:new SqliteSessions(),secret:secret||'cinetix-local-development-secret-rotate-for-production',
  resave:false,saveUninitialized:false,cookie:{httpOnly:true,sameSite:'lax',secure:production,maxAge}}))
app.get('/api/auth/me',(req,res)=>{
  req.session.csrf||=randomBytes(32).toString('hex')
  res.set('Cache-Control','no-store').json({user:req.session.user||null,csrf:req.session.csrf})
})
app.use('/api',(req,res,next)=>{
  res.set('Cache-Control','no-store')
  if(['GET','HEAD','OPTIONS'].includes(req.method)) return next()
  const expected=Buffer.from(req.session.csrf||'')
  const actual=Buffer.from(req.get('X-CSRF-Token')||'')
  if(expected.length===32*2&&actual.length===expected.length&&timingSafeEqual(actual,expected)) return next()
  res.status(403).json({error:'Your session changed. Refresh the page and try again.'})
})
const attempts=new Map()
const rate=(req,res,next)=>{
  const now=Date.now()
  for(const [key,value] of attempts) if(value.until<=now) attempts.delete(key)
  const key=req.ip
  const record=attempts.get(key)||{count:0,until:now+600000}
  attempts.set(key,record)
  if(++record.count>25) return res.status(429).json({error:'Too many attempts. Try again in 10 minutes.'})
  next()
}
const normalizeEmail=value=>typeof value==='string'?value.trim().toLowerCase():''
const validEmail=email=>email.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
const validPassword=value=>typeof value==='string'&&value.length>=8&&Buffer.byteLength(value)<=72
const dummyHash=bcrypt.hashSync(randomBytes(18).toString('hex'),12)
function establish(req,res,next,row) {
  req.session.regenerate(error=>{
    if(error) return next(error)
    const {id,name,email,role}=row
    req.session.user={id,name,email,role}
    req.session.csrf=randomBytes(32).toString('hex')
    res.json({user:req.session.user,csrf:req.session.csrf})
  })
}
const login=role=>async(req,res,next)=>{
  const email=normalizeEmail(req.body.email)
  const password=req.body.password
  requireValue(validEmail(email)&&typeof password==='string'&&Buffer.byteLength(password)<=72,'Enter an email address and password.')
  const row=get('SELECT * FROM users WHERE email=?',email)
  const correct=await bcrypt.compare(password,row?.hash||dummyHash)
  requireValue(row&&correct&&(!role||row.role===role),'Email or password is incorrect.',401)
  establish(req,res,next,row)
}
app.post('/api/auth/login',rate,login())
app.post('/api/admin/login',rate,login('admin'))
app.post('/api/auth/register',rate,async(req,res,next)=>{
  const {name,password,confirm}=req.body
  const email=normalizeEmail(req.body.email)
  requireValue(typeof name==='string'&&name.trim().length>=2&&name.trim().length<=100,'Enter your full name.')
  requireValue(validEmail(email),'Enter a valid email address.')
  requireValue(validPassword(password)&&password===confirm,'Use a password of at least 8 characters and confirm it.')
  const hash=await bcrypt.hash(password,12)
  const row=transaction(()=>{
    requireValue(!get('SELECT id FROM users WHERE email=?',email),'This email is already registered.',409)
    const id=Number(run('INSERT INTO users(name,email,hash) VALUES(?,?,?)',name.trim(),email,hash).lastInsertRowid)
    return {id,name:name.trim(),email,role:'customer'}
  })
  establish(req,res,next,row)
})
app.post('/api/auth/logout',(req,res,next)=>req.session.destroy(error=>{
  if(error) return next(error)
  res.clearCookie('cinetix.sid').json({ok:true})
}))
app.put('/api/auth/profile',customer,async(req,res)=>{
  const {name,password,current}=req.body
  const email=normalizeEmail(req.body.email)
  const user=req.session.user
  requireValue(typeof name==='string'&&name.trim().length>=2&&name.trim().length<=100&&validEmail(email),'Enter a valid name and email.')
  const row=get('SELECT hash FROM users WHERE id=?',user.id)
  if(password||email!==user.email) requireValue(typeof current==='string'&&await bcrypt.compare(current,row.hash),'Enter your current password.')
  if(password) requireValue(validPassword(password),'Use at least 8 characters for the new password.')
  const hash=password?await bcrypt.hash(password,12):row.hash
  transaction(()=>{
    requireValue(!get('SELECT id FROM users WHERE email=? AND id!=?',email,user.id),'This email is already registered.',409)
    requireValue(run('UPDATE users SET name=?,email=?,hash=? WHERE id=? AND hash=?',name.trim(),email,hash,user.id,row.hash).changes,'Account changed. Retry your update.',409)
  })
  req.session.user={...user,name:name.trim(),email}
  res.json(req.session.user)
})

const includes=(needle,...values)=>values.some(value=>String(value??'').toLowerCase().includes(needle))
const query=(req,key)=>String(req.query[key]||'').trim().toLowerCase().slice(0,200)
const istDay=starts=>new Date(starts+19800000).toISOString().slice(0,10)
function showFilters(req,shows) {
  const location=query(req,'location'), language=query(req,'language'), date=query(req,'date'), time=query(req,'time')
  const movie=query(req,'movie'), priceText=query(req,'price'), price=Number(priceText)
  return shows.filter(s=>(!location||includes(location,s.city,s.area,s.pin))&&(!language||includes(language,s.language))
    &&(!date||istDay(s.starts)===date)&&(!time||new Date(s.starts+19800000).toISOString().slice(11,16)>=time)
    &&(!movie||includes(movie,s.title))&&(!priceText||(s.low!==null&&s.low<=price*100)))
}
app.get('/api/locations',(req,res)=>res.json(all('SELECT DISTINCT city,area,pin FROM theatres WHERE archived=0 ORDER BY city')))
app.get('/api/movies',(req,res)=>{
  const q=query(req,'q'),genre=query(req,'genre'),language=query(req,'language'),status=query(req,'status')
  const shows=showFilters(req,publicShows())
  const rows=all("SELECT * FROM movies WHERE status!='archived' ORDER BY "+(req.query.sort==='release'?'release_date DESC':'rating DESC'))
    .map(movie=>({...movie,shows:shows.filter(s=>s.movie_id===movie.id).length}))
    .filter(movie=>(!q||includes(q,movie.title,movie.genre,movie.language))
      &&(!genre||includes(genre,movie.genre))&&(!language||includes(language,movie.language))
      &&(!status||(status==='now'?movie.shows>0:movie.status===status))
      &&(!query(req,'location')||movie.status==='soon'||movie.shows>0))
  res.json(rows)
})
app.get('/api/movies/:id',(req,res)=>{
  const movie=get("SELECT * FROM movies WHERE id=? AND status!='archived'",req.params.id)
  requireValue(movie,'Movie not found.',404)
  res.json({...movie,shows:showFilters(req,publicShows().filter(s=>s.movie_id===movie.id))})
})
function distance(lat,lon,t) {
  const rad=Math.PI/180
  const a=Math.sin((t.lat-lat)*rad/2)**2+Math.cos(lat*rad)*Math.cos(t.lat*rad)*Math.sin((t.lon-lon)*rad/2)**2
  return Math.round(12742*Math.asin(Math.sqrt(Math.min(1,a)))*10)/10
}
app.get('/api/theatres',(req,res)=>{
  const q=query(req,'q'),location=query(req,'location'),movie=query(req,'movie')
  const lat=Number(req.query.lat),lon=Number(req.query.lon),hasCoords=Number.isFinite(lat)&&Number.isFinite(lon)&&Math.abs(lat)<=90&&Math.abs(lon)<=180
  const shows=showFilters(req,publicShows())
  res.json(all('SELECT t.*,(SELECT count(*) FROM screens WHERE theatre_id=t.id) AS screens FROM theatres t WHERE archived=0 ORDER BY city')
    .filter(t=>(!q||includes(q,t.name,t.address,t.city,t.area,t.pin)||shows.some(s=>s.theatre_id===t.id&&includes(q,s.title,s.language,s.genre)))
      &&(!location||includes(location,t.city,t.area,t.pin)))
    .map(t=>({...t,distance:hasCoords?distance(lat,lon,t):null,shows:shows.filter(s=>s.theatre_id===t.id)}))
    .filter(t=>(!hasCoords||!req.query.distance||t.distance<=Number(req.query.distance))
      &&(!(movie||req.query.date||req.query.language||req.query.price||req.query.time)||t.shows.length))
    .sort((a,b)=>(a.distance??0)-(b.distance??0)))
})
app.get('/api/theatres/:id',(req,res)=>{
  const t=get('SELECT * FROM theatres WHERE id=? AND archived=0',req.params.id)
  requireValue(t,'Theatre not found.',404)
  res.json({...t,screens:all('SELECT * FROM screens WHERE theatre_id=? ORDER BY number',t.id),
    shows:showFilters(req,publicShows().filter(s=>s.theatre_id===t.id))})
})
app.get('/api/shows/:id',(req,res)=>{
  const s=get(schedule+" WHERE sh.id=? AND sh.status='scheduled' AND sh.starts>? AND m.status!='archived' AND t.archived=0",req.params.id,Date.now())
  requireValue(s,'This show is unavailable.',404)
  const user=req.session.user?.id||0
  const seats=seatMap(s.id,user)
  const hold=get("SELECT id,expires,fee FROM bookings WHERE show_id=? AND user_id=? AND status='pending' AND expires>?",s.id,user,Date.now())
  const config=settings()
  res.json({...s,seats,hold,fee:hold?.fee??config.fee,maxSeats:config.maxSeats,now:Date.now()})
})
app.use('/api/admin',admin)
app.use('/api',booking)
app.use('/api',(req,res)=>res.status(404).json({error:'This endpoint does not exist.'}))
const root=fileURLToPath(new URL('../public/',import.meta.url))
app.use('/uploads',express.static('uploads',{immutable:true,maxAge:'1d'}))
app.use('/vendor/qr',express.static(fileURLToPath(new URL('../node_modules/html5-qrcode/',import.meta.url))))
app.use(express.static(root,{index:false}))
app.get('/admin/login',(req,res)=>res.redirect(req.session.user?.role==='admin'?'/admin':'/login'))
app.get(['/admin','/admin/{*page}'],(req,res)=>{
  if(req.session.user?.role!=='admin') return res.redirect('/login')
  res.sendFile('index.html',{root})
})
app.get(['/', '/movies','/movies/:id','/theatres','/theatres/:id','/login','/register','/profile','/bookings','/bookings/:id','/seats/:id','/checkout/:id','/payment/:id','/confirmation/:id','/search'],(req,res)=>res.sendFile('index.html',{root}))
app.use((error,req,res,next)=>{
  if(res.headersSent) return next(error)
  const status=error.status|| (error.code==='LIMIT_FILE_SIZE'?413:error.code?.startsWith('SQLITE_CONSTRAINT')?409:500)
  if(status>=500) console.error(error)
  res.status(status).json({error:status===413?'Image exceeds the 6 MB limit.':status===409&&!error.status?'That change conflicts with an existing record.':status>=500?'Something went wrong. Try again.':error.message})
})
const interval=setInterval(()=>transaction(()=>expire()),30000)
interval.unref()
const port=Number(process.env.PORT||3000)
app.listen(port,process.env.HOST||'127.0.0.1',()=>console.log('CINÉTIX listening on port '+port))
