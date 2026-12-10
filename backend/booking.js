import { Router } from 'express'
import { randomBytes } from 'node:crypto'
import QRCode from 'qrcode'
import PDFDocument from 'pdfkit'
import { all,get,run,ref,settings,transaction,requireValue,expire,seatMap,schedule } from './db.js'

export const booking = Router()
export const customer = (req,res,next) => req.session.user?.role==='customer'
  ? next() : res.status(401).json({error:'Sign in as a customer to continue.'})
const methods = ['UPI','Credit Card','Debit Card','Net Banking','Wallet']
const detailsQuery = `SELECT b.*, u.name AS customer,u.email, m.title,m.poster,
  t.name AS theatre,t.id AS theatre_id,t.address,sc.name AS screen,s.starts
  FROM bookings b JOIN users u ON u.id=b.user_id JOIN shows s ON s.id=b.show_id
  JOIN movies m ON m.id=s.movie_id JOIN screens sc ON sc.id=s.screen_id JOIN theatres t ON t.id=sc.theatre_id`

export function bookingDetails(id,user) {
  const row = user ? get(detailsQuery+' WHERE b.id=? AND b.user_id=?',id,user) : get(detailsQuery+' WHERE b.id=?',id)
  requireValue(row,'Booking not found.',404)
  const seats = all(`SELECT ss.label,ss.category,bs.price,tk.id AS ticket,tk.checked,tk.void
    FROM booking_seats bs JOIN show_seats ss ON ss.id=bs.show_seat_id LEFT JOIN tickets tk
    ON tk.booking_id=bs.booking_id AND tk.show_seat_id=bs.show_seat_id WHERE bs.booking_id=? ORDER BY ss.y,ss.x`,id)
  return {...row,seats,payments:all('SELECT * FROM payments WHERE booking_id=? ORDER BY created DESC',id)}
}
export function cancelBooking(row,force=false) {
  requireValue(['pending','confirmed'].includes(row.status),'This booking cannot be cancelled.',409)
  if (row.status==='confirmed' && !force) {
    requireValue(row.starts-Date.now()>=settings().cancelMinutes*60000,'This booking is past the cancellation cutoff.',409)
    requireValue(!row.seats.some(seat=>seat.checked),'A checked-in booking cannot be cancelled.',409)
  }
  run("UPDATE bookings SET status='cancelled' WHERE id=?",row.id)
  run('UPDATE booking_seats SET active=0 WHERE booking_id=?',row.id)
  run('UPDATE tickets SET void=1 WHERE booking_id=?',row.id)
  run("UPDATE payments SET status='refunded' WHERE booking_id=? AND status='successful'",row.id)
}

booking.put('/shows/:id/hold',customer,(req,res)=>{
  const { seats } = req.body
  const options = settings()
  requireValue(Array.isArray(seats) && seats.length<=options.maxSeats && seats.every(Number.isSafeInteger)
    && new Set(seats).size===seats.length,'Choose up to '+options.maxSeats+' different seats.')
  res.json(transaction(()=>{
    const now = Date.now()
    expire(now)
    const show = get(schedule+" WHERE sh.id=? AND sh.status='scheduled' AND sh.starts>? AND m.status!='archived' AND t.archived=0",req.params.id,now)
    requireValue(show,'This show is unavailable.',404)
    const user = req.session.user.id
    const previous = get("SELECT * FROM bookings WHERE user_id=? AND show_id=? AND status='pending'",user,show.id)
    const map = seatMap(show.id,user)
    const selected = seats.map(id=>map.find(seat=>seat.id===id))
    requireValue(selected.every(seat=>seat && ['available','selected'].includes(seat.state)), 'A selected seat is no longer available.',409)
    if (!seats.length) {
      if (previous) cancelBooking(bookingDetails(previous.id,user))
      return {booking:null}
    }
    const id = previous?.id || ref('CT-')
    const expires = previous?.expires || Math.min(now+300000,show.starts)
    const subtotal = selected.reduce((sum,seat)=>sum+seat.price,0)
    const fee = previous?.fee ?? options.fee
    if (previous) run('DELETE FROM booking_seats WHERE booking_id=?',id)
    else run("INSERT INTO bookings VALUES(?,?,?,'pending',?,?,?,?)",id,user,show.id,now,expires,subtotal,fee)
    run('UPDATE bookings SET subtotal=? WHERE id=?',subtotal,id)
    for (const seat of selected) run('INSERT INTO booking_seats VALUES(?,?,?,1)',id,seat.id,seat.price)
    return {booking:bookingDetails(id,user)}
  }))
})

booking.get('/bookings',customer,(req,res)=>{
  transaction(()=>expire())
  res.json(all("SELECT id FROM bookings WHERE user_id=? AND status IN ('confirmed','cancelled') ORDER BY created DESC",req.session.user.id)
    .map(row=>bookingDetails(row.id,req.session.user.id)))
})
booking.get('/bookings/:id',customer,(req,res)=>{
  transaction(()=>expire())
  res.json(bookingDetails(req.params.id,req.session.user.id))
})
booking.post('/bookings/:id/cancel',customer,(req,res)=>{
  transaction(()=>{
    expire()
    const row=bookingDetails(req.params.id,req.session.user.id)
    cancelBooking(row)
  })
  res.json({ok:true})
})
booking.post('/bookings/:id/payment',customer,(req,res)=>{
  const {method,outcome,key}=req.body
  requireValue(methods.includes(method)&&['successful','failed','cancelled'].includes(outcome)
    && typeof key==='string' && /^[a-zA-Z0-9-]{8,90}$/.test(key),'Choose a simulation method and outcome.')
  res.json(transaction(()=>{
    expire()
    const row=bookingDetails(req.params.id,req.session.user.id)
    const replay=get('SELECT * FROM payments WHERE booking_id=? AND request=?',row.id,key)
    if (replay || row.status==='confirmed') return {status:replay?.status || 'successful',booking:row}
    requireValue(row.status==='pending'&&row.expires>Date.now(),'Your reservation has expired.',409)
    run('INSERT INTO payments VALUES(?,?,?,?,?,?,?)',ref('TX-'),row.id,key,method,row.subtotal+row.fee,outcome,Date.now())
    if (outcome==='cancelled') cancelBooking(row)
    if (outcome==='successful') {
      run("UPDATE bookings SET status='confirmed' WHERE id=?",row.id)
      for (const seat of all('SELECT show_seat_id FROM booking_seats WHERE booking_id=? AND active=1',row.id)) {
        run('INSERT INTO tickets(id,token,booking_id,show_seat_id) VALUES(?,?,?,?)',
          ref('TKT-'),randomBytes(32).toString('base64url'),row.id,seat.show_seat_id)
      }
    }
    return {status:outcome,booking:bookingDetails(row.id,req.session.user.id)}
  }))
})

function ticketList(req) {
  const row = bookingDetails(req.params.id,req.session.user.id)
  requireValue(row.status!=='cancelled','Tickets are unavailable for a cancelled booking.',410)
  const tickets = all(`SELECT tk.*,ss.label,ss.category FROM tickets tk JOIN show_seats ss ON ss.id=tk.show_seat_id
    WHERE tk.booking_id=? AND tk.void=0 AND (?='' OR tk.id=?) ORDER BY ss.y,ss.x`,row.id,req.query.ticket||'',req.query.ticket||'')
  requireValue(tickets.length,'Ticket not found.',404)
  return [row,tickets]
}

booking.get('/bookings/:id/qr',customer,async(req,res)=>{
  const [,tickets]=ticketList(req)
  res.type('png').send(await QRCode.toBuffer(tickets[0].token,{width:360,margin:4}))
})
booking.get('/bookings/:id/pdf',customer,async(req,res)=>{
  const [row,tickets]=ticketList(req)
  const codes=await Promise.all(tickets.map(ticket=>QRCode.toBuffer(ticket.token,{width:360,margin:4})))
  const doc=new PDFDocument({autoFirstPage:false})
  res.type('pdf').attachment(row.id+'.pdf')
  doc.pipe(res)
  tickets.forEach((ticket,i)=>{
    doc.addPage({size:[580,320],margin:28})
    doc.rect(0,0,580,320).fill('#FAF4E9')
    doc.fillColor('#151413').fontSize(15).text('CINETIX  /  CINEMA ADMISSION',28,30)
    doc.font('Times-Bold').fontSize(29).text(row.title,28,70,{width:330})
    doc.font('Helvetica').fontSize(12).text(row.theatre+'  ·  '+row.screen,28,122,{width:320})
    doc.text(row.address,28,145,{width:320})
    doc.text(new Date(row.starts).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'}),28,175)
    doc.fontSize(22).text(ticket.label+'  /  '+ticket.category,28,208)
    doc.fontSize(9).text(row.id+'   '+ticket.id,28,260)
    doc.text(ticket.void?'Cancelled':ticket.checked?'Checked in':'Confirmed',28,278)
    doc.image(codes[i],368,70,{width:174})
  })
  doc.end()
})
