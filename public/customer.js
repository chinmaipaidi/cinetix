import { $,main,esc,params,state,api,updateSession,notice,heading,section,empty,btn,image,select,input,errorBox,bindForm,confirmAction,seatGrid,legend,money,clock,href,icon } from './core.js'

const go=url=>location.assign(url)
const signIn=()=>href('/login',{next:location.pathname+location.search})
const showInfo=s=>'<div class="row">'+image(s.poster,'','thumb')+'<div><h3>'+esc(s.title)+'</h3><p>'+esc(s.theatre)+' · '+esc(s.screen)+'</p><p class="muted minor">'+clock(s.starts)+' IST</p></div></div>'
const total=b=>b.subtotal+b.fee
const ticketLink=(id,format,ticket)=>href('/api/bookings/'+id+'/'+format,{ticket})
const priceLines=(subtotal,fee)=>'<p class="row spread"><span>Tickets</span><span>'+money(subtotal)+'</span></p><p class="row spread"><span>Convenience fee</span><span>'+money(fee)+'</span></p><p class="row spread price"><span>Total</span><span>'+money(subtotal+fee)+'</span></p>'
const countdown=()=>'<span class="countdown" data-timer></span>'
function timer(expiry,ended){
  const tick=()=>{
    const el=$('[data-timer]')
    if(!el) return
    const remaining=Math.max(0,Math.ceil((expiry-Date.now())/1000))
    el.textContent=expiry?Math.floor(remaining/60)+':'+String(remaining%60).padStart(2,'0'):''
    if(expiry&&!remaining&&ended){const done=ended;ended=null;done()}
  }
  tick()
  return setInterval(tick,500)
}
async function authPage(page){
  const register=page==='register'
  const next=params.get('next')||'/'
  const destination=/^\/(?:seats|checkout|payment|bookings|profile)(?:\/|\?|$)/.test(next)?next:'/'
  const title=register?'Create an account':'Sign in'
  main.innerHTML=section('<div class="narrow panel stack">'+heading(title)+
    '<form class="stack">'+errorBox()+(register?input('name','Full name','','text','required autocomplete="name"'):'')+
    input('email','Email address','','email','required autocomplete="email"')+
    input('password','Password','','password','required autocomplete="'+(register?'new-password':'current-password')+'"')+
    (register?input('confirm','Confirm password','','password','required minlength="8" autocomplete="new-password"'):'')+
    '<button type="button" id="password-toggle" class="text-btn" aria-pressed="false">Show password</button><div><button class="primary">'+title+'</button></div></form>'+
    btn(href(register?'/login':'/register',{next:destination}),register?'Already registered? Sign in':'Create an account')+'</div>')
  $('#password-toggle').onclick=event=>{
    const field=$('input[name=password]')
    const visible=field.type==='password'
    field.type=visible?'text':'password'
    event.target.textContent=visible?'Hide password':'Show password'
    event.target.setAttribute('aria-pressed',String(visible))
  }
  bindForm($('form',main),async data=>{
    updateSession(await api(register?'/auth/register':'/auth/login','POST',data))
    go(state.user.role==='admin'?'/admin':destination)
  })
}
async function profile(){
  main.innerHTML=section('<div class="narrow panel stack">'+heading('Your profile')+'<form class="stack">'+errorBox()+
    input('name','Full name',state.user.name,'text','required autocomplete="name"')+input('email','Email address',state.user.email,'email','required autocomplete="email"')+
    input('current','Current password for email or password changes','','password','autocomplete="current-password"')+
    input('password','New password','','password','minlength="8" autocomplete="new-password"')+
    '<button class="primary">Save changes</button></form><div class="row">'+btn('/bookings','My bookings')+'<button id="logout">Sign out</button></div></div>')
  bindForm($('form',main),async data=>{
    state.user=await api('/auth/profile','PUT',data)
    $('input[name=current]').value=''
    $('input[name=password]').value=''
    notice('Profile updated.')
  })
  $('#logout').onclick=async()=>{await api('/auth/logout','POST');go('/')}
}
async function seats(id){
  let show=await api('/shows/'+id)
  let receivedAt=Date.now()
  let busy=false
  const viewer=state.user?.role==='customer'
  main.innerHTML=section('<p class="eyebrow">1 of 3 · Seats</p>'+heading('Choose your seats')+
    '<div class="split"><div class="stack">'+showInfo(show)+legend+'<p class="muted minor">Select up to '+show.maxSeats+' seats.</p><div id="map"></div></div>'+
    '<aside class="panel summary seat-summary" id="summary" aria-label="Booking summary"></aside></div>')
  const region=$('#map')
  const summary=$('#summary')
  function render(){
    const held=show.seats.filter(s=>s.state==='selected')
    const scroll=$('.room',region)?.scrollLeft||0
    const focused=document.activeElement?.dataset.seat
    const layout=seatGrid(show.seats)
    if(region.innerHTML!==layout){
      region.innerHTML=layout
      $('.room',region).scrollLeft=scroll
      if(focused) region.querySelector('[data-seat="'+focused+'"]:not(:disabled)')?.focus({preventScroll:true})
    }
    const prices=held.reduce((sum,seat)=>sum+seat.price,0)
    const details='<div class="row spread"><strong>'+(held.length?esc(held.map(s=>s.label).join(', ')):'No seats selected')+'</strong>'+countdown()+'</div>'+
      '<div class="summary-extra">'+(held.length?'<p class="muted minor">'+held.map(s=>esc(s.label+' '+s.category)+' '+money(s.price)).join(' · ')+'</p>':'')+priceLines(prices,held.length?show.fee:0)+'</div>'+
      '<div class="row spread"><strong class="mobile-total">'+money(prices+(held.length?show.fee:0))+'</strong>'+
      (show.hold&&held.length?btn('/checkout/'+show.hold.id,'Continue','primary'):viewer?'<button disabled>Continue</button>':btn(signIn(),'Sign in to reserve','primary'))+'</div>'
    if(summary.dataset.sign!==details){
      summary.innerHTML=details
      summary.dataset.sign=details
    }
    updateTimer()
  }
  async function refresh(){
    if(busy) return
    try{
      const next=await api('/shows/'+id)
      if(busy) return
      show=next
      receivedAt=Date.now()
      render()
    }catch(error){notice(error.message)}
  }
  region.addEventListener('click',async event=>{
    const node=event.target.closest('[data-seat]')
    if(!node||busy) return
    if(!viewer){go(signIn());return}
    const chosen=new Set(show.seats.filter(s=>s.state==='selected').map(s=>s.id))
    const seat=Number(node.dataset.seat)
    if(chosen.has(seat)) chosen.delete(seat)
    else chosen.add(seat)
    if(chosen.size>show.maxSeats){notice('Choose at most '+show.maxSeats+' seats.');return}
    busy=true
    try{
      await api('/shows/'+id+'/hold','PUT',{seats:[...chosen]})
      show=await api('/shows/'+id)
      receivedAt=Date.now()
      render()
    }catch(error){notice(error.message)}
    finally{busy=false}
  })
  function updateTimer(){
    const node=$('[data-timer]',summary)
    if(!show.hold){node.textContent='';return}
    const n=Math.max(0,Math.ceil((show.hold.expires-show.now-(Date.now()-receivedAt))/1000))
    node.textContent=Math.floor(n/60)+':'+String(n%60).padStart(2,'0')
  }
  render()
  setInterval(refresh,3000)
  setInterval(updateTimer,500)
}
async function checkout(page,id){
  const booking=await api('/bookings/'+id)
  if(booking.status==='confirmed'){go('/confirmation/'+id);return}
  if(booking.status!=='pending'){main.innerHTML=section(heading('Reservation ended')+btn('/seats/'+booking.show_id,'Choose seats again','primary'));return}
  const paying=page==='payment'
  const methods=['UPI','Credit Card','Debit Card','Net Banking','Wallet']
  main.innerHTML=section('<p class="eyebrow">'+(paying?'3 of 3 · Payment':'2 of 3 · Checkout')+'</p>'+heading(paying?'Mock payment':'Review your booking')+
    '<div class="split"><div class="panel stack">'+showInfo(booking)+'<p class="muted">'+esc(booking.address)+'</p><hr class="rule">'+
    booking.seats.map(s=>'<p class="row spread"><span>'+esc(s.label+' · '+s.category)+'</span><strong>'+money(s.price)+'</strong></p>').join('')+
    '<p class="minor muted">Booking '+esc(booking.id)+'</p>'+
    (paying?'<div class="error"><strong>MOCK PAYMENT — NO REAL MONEY WILL BE CHARGED.</strong></div><form class="stack" id="pay-form">'+errorBox()+
      select('method','Payment method',methods)+'<div id="dummy"></div><div class="row"><button class="primary" value="successful">Simulate successful payment</button><button value="failed">Simulate failed payment</button><button value="cancelled">Cancel payment</button></div></form>':'')+'</div>'+
    '<aside class="panel summary stack"><h2>Order total</h2><div class="row spread"><span class="muted">Reservation ends in</span>'+countdown()+'</div>'+priceLines(booking.subtotal,booking.fee)+
    (!paying?'<div class="row">'+btn('/payment/'+id,'Proceed to payment','primary')+btn('/seats/'+booking.show_id,'Change seats')+'<button id="cancel-booking">Cancel booking</button></div>':'')+'</aside></div>')
  timer(booking.expires,()=>go('/checkout/'+id))
  $('#cancel-booking')?.addEventListener('click',async()=>{
    if(!await confirmAction('Release these seats?','This reservation will end immediately.','Release seats')) return
    try{await api('/bookings/'+id+'/cancel','POST');go('/seats/'+booking.show_id)}catch(error){notice(error.message)}
  })
  if(!paying) return
  const display=()=>{
    const method=$('select[name=method]').value
    $('#dummy').innerHTML=method==='UPI'?input('demo','Demo UPI ID','cinema@demo','text','readonly') :
      method==='Wallet'?select('demo','Demo wallet',['CINÉTIX test wallet','Sample wallet']):
      method==='Net Banking'?select('demo','Demo bank',['Sample Bank','Cinema Test Bank']):
      '<div class="form-grid">'+input('holder','Demo cardholder','Cinetix Guest','text','readonly')+
        input('card','Demo card number','4111 1111 1111 1111','text','readonly')+input('expiry','Demo expiry','12/39','text','readonly')+
        input('cvv','Demo CVV','000','text','readonly')+'</div>'
  }
  $('select[name=method]').onchange=display
  display()
  let submitting=false
  bindForm($('#pay-form'),async({method},event)=>{
    if(submitting) return
    submitting=true
    const button=event.submitter
    const label=button.textContent
    button.textContent='Processing…'
    try{
      const result=await api('/bookings/'+id+'/payment','POST',{method,outcome:button.value,key:crypto.randomUUID()})
      if(result.status==='successful') go('/confirmation/'+id)
      else if(result.status==='cancelled') go('/seats/'+booking.show_id)
      else throw new Error('Payment simulation failed. Retry before your reservation expires.')
    }finally{submitting=false;button.textContent=label}
  })
}
const ticketCount=count=>count+' '+(count===1?'ticket':'tickets')
function bookingCard(b){
  const count=b.seats.filter(s=>s.ticket).length
  const status=b.status==='cancelled'?'Cancelled':b.starts<Date.now()?'Past':'Confirmed'
  return '<article class="booking-row">'+image(b.poster,'','booking-art')+
    '<div class="booking-row-copy"><p class="booking-row-time">'+clock(b.starts)+' IST</p><h2>'+esc(b.title)+'</h2>'+
    '<p class="muted">'+esc(b.theatre)+' · '+esc(b.screen)+'</p><p class="booking-row-seats"><strong>'+
    esc(b.seats.map(s=>s.label).join(', '))+'</strong> <span class="muted">· '+ticketCount(count)+'</span></p></div>'+
    '<div class="booking-row-action"><strong>'+money(total(b))+'</strong>'+
    (status==='Cancelled'?'<span class="ticket-status is-inactive">Cancelled</span>':'')+
    btn('/bookings/'+b.id,'View booking')+'</div></article>'
}
function ticketFace(b,s){
  const status=s.void?'Cancelled':s.checked?'Checked in':'Confirmed'
  return '<article class="ticket admission-ticket"><div class="ticket-body">'+
    '<p class="ticket-brand">CINÉTIX <span>Admission</span></p><h3>'+esc(b.title)+'</h3>'+
    '<p class="ticket-venue">'+esc(b.theatre)+'<br><small>'+esc(b.address)+'</small></p>'+
    '<dl class="ticket-facts"><div><dt>Showtime</dt><dd>'+clock(b.starts)+' IST</dd></div>'+
    '<div><dt>Screen</dt><dd>'+esc(b.screen)+'</dd></div>'+
    '<div><dt>Seat</dt><dd>'+esc(s.label+' · '+s.category)+'</dd></div></dl>'+
    '<small class="ticket-id">'+esc(s.ticket)+'</small></div>'+
    '<div class="ticket-stub"><span class="ticket-status '+(status==='Confirmed'?'':'is-inactive')+'">'+status+'</span>'+
    '<img src="'+esc(ticketLink(b.id,'qr',s.ticket))+'" alt="Admission QR for seat '+esc(s.label)+'">'+
    '<strong>Seat '+esc(s.label)+'</strong></div></article>'
}
const ticketIcons={
  download:'<path d="M12 3v12m-4-4 4 4 4-4M5 16v4h14v-4"/>',
  qr:'<path d="M3 3h6v6H3zM15 3h6v6h-6zM3 15h6v6H3zM15 15h3v3h3v3h-6zM12 12h2m4 0h3m-9 6v3"/>',
  print:'<path d="M6 8V3h12v5M6 17H4a1 1 0 0 1-1-1v-5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v5a1 1 0 0 1-1 1h-2M6 14h12v7H6z"/>',
  share:'<path d="M12 15V3m-4 4 4-4 4 4M5 11v9h14v-9"/>'
}
const ticketIcon=name=>'<svg class="icon" aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">'+ticketIcons[name]+'</svg>'
function ticketSection(booking,tickets,picked){
  if(!picked) return ''
  const tabs=tickets.length>1?'<nav class="ticket-tabs actions" aria-label="Choose a seat ticket">'+tickets.map(s=>
    '<a class="btn'+(s===picked?' primary':'')+'" href="'+esc(href(location.pathname,{ticket:s.ticket})+'#ticket')+
    '" '+(s===picked?'aria-current="page"':'')+'>'+esc(s.label)+'</a>').join('')+'</nav>':''
  const primary=tickets.length===1?'Download ticket PDF':'Download all tickets'
  const pdf=ticketLink(booking.id,'pdf',tickets.length===1?picked.ticket:undefined)
  return '<section id="ticket" class="ticket-section"><div class="ticket-heading"><h2>Admission '+(tickets.length===1?'ticket':'tickets')+
    '</h2><span class="muted">'+ticketCount(tickets.length)+'</span></div>'+tabs+ticketFace(booking,picked)+
    '<div class="ticket-actions actions"><a class="btn primary" href="'+esc(pdf)+'">'+ticketIcon('download')+primary+'</a>'+
    '<div class="ticket-tools" role="group" aria-label="Tools for seat '+esc(picked.label)+'">'+
    (tickets.length>1?'<a class="btn" href="'+esc(ticketLink(booking.id,'pdf',picked.ticket))+'" aria-label="Download this ticket PDF">'+ticketIcon('download')+'This ticket</a>':'')+
    '<a class="btn" download="'+esc(picked.ticket)+'.png" href="'+esc(ticketLink(booking.id,'qr',picked.ticket))+
    '">'+ticketIcon('qr')+'Download QR</a><button id="print">'+ticketIcon('print')+'Print ticket</button>'+
    '<button id="share">'+ticketIcon('share')+'Share ticket</button></div></div></section>'
}
function bookingReceipt(booking,tickets,transaction){
  const canCancel=booking.status==='confirmed'&&booking.starts>Date.now()&&!tickets.some(s=>s.checked)
  const status={confirmed:'Confirmed',cancelled:'Cancelled',pending:'Pending'}[booking.status]||booking.status
  return '<aside class="panel booking-receipt"><h2>Booking summary</h2><dl>'+
    '<div><dt>Status</dt><dd>'+esc(status)+'</dd></div>'+
    '<div><dt>Seats</dt><dd>'+esc(booking.seats.map(s=>s.label).join(', '))+'</dd></div>'+
    '<div class="receipt-reference"><dt>Booking reference</dt><dd class="booking-reference">'+esc(booking.id)+'</dd></div>'+
    '<div class="receipt-total"><dt>'+(transaction?(transaction.status==='refunded'?'Refunded':'Total paid'):'Total')+'</dt><dd>'+money(total(booking))+'</dd></div></dl>'+
    (transaction?'<details><summary>Payment details</summary><p>'+esc(transaction.method+' · '+transaction.status)+'</p><p class="booking-reference">'+esc(transaction.id)+'</p></details>':'')+
    (canCancel?'<button id="cancel-confirmed" class="text-btn danger actions">Cancel booking</button>':'')+'</aside>'
}
async function bookings(page,id){
  if(!id){
    const list=await api('/bookings')
    const views=['Upcoming','Past','Cancelled']
    const tab=views.includes(params.get('view'))?params.get('view'):'Upcoming'
    const filtered=list.filter(row=>row.status==='cancelled'?tab==='Cancelled':row.starts>=Date.now()?tab==='Upcoming':tab==='Past')
    main.innerHTML=section(heading('My bookings')+'<nav class="booking-tabs" aria-label="Booking history">'+
      views.map(view=>'<a href="'+href('/bookings',{view})+'" '+(view===tab?'aria-current="page"':'')+'>'+view+'</a>').join('')+'</nav>'+
      (filtered.length?'<div class="booking-list">'+filtered.map(bookingCard).join('')+'</div>':
        empty('No '+tab.toLowerCase()+' bookings.')+(tab==='Upcoming'?btn('/movies','Browse movies','primary'):'')),'booking-page')
    return
  }
  const booking=await api('/bookings/'+id)
  const tickets=booking.seats.filter(s=>s.ticket)
  const activeTickets=booking.status==='confirmed'?tickets.filter(s=>!s.void):[]
  const picked=activeTickets.find(s=>s.ticket===params.get('ticket'))||activeTickets[0]
  const transaction=booking.payments.find(p=>['successful','refunded'].includes(p.status))
  const confirmation=page==='confirmation'&&booking.status==='confirmed'
  main.innerHTML=section('<div class="booking-page-heading"><div>'+
    (confirmation?'<p class="eyebrow">Payment successful</p>':'')+heading(confirmation?'Booking confirmed':'Booking details')+
    '</div><a class="back-bookings actions" href="/bookings">'+icon('back')+'<span>My bookings</span></a></div>'+
    '<div class="booking-detail-layout'+(picked?'':' no-admission')+'">'+ticketSection(booking,activeTickets,picked)+
    (!picked?'<div class="panel booking-show-info">'+showInfo(booking)+'<p class="booking-unavailable">'+
      (booking.status==='cancelled'?'Tickets are unavailable for this cancelled booking.':'There are no active admission tickets for this booking.')+'</p></div>':'')+
    bookingReceipt(booking,tickets,transaction)+'</div>','booking-page booking-detail')
  $('#print')?.addEventListener('click',()=>window.print())
  $('#share')?.addEventListener('click',async()=>{
    try{
      const response=await fetch(ticketLink(id,'pdf',picked.ticket))
      if(!response.ok) throw new Error('Could not open the ticket PDF.')
      const file=new File([await response.blob()],picked.ticket+'.pdf',{type:'application/pdf'})
      if(navigator.canShare?.({files:[file]})) await navigator.share({files:[file],title:booking.title+' · '+picked.label})
      else {go(ticketLink(id,'pdf',picked.ticket));notice('Ticket PDF ready to share.')}
    }catch(error){if(error.name!=='AbortError') notice(error.message)}
  })
  $('#cancel-confirmed')?.addEventListener('click',async()=>{
    if(!await confirmAction('Cancel this booking?','Its tickets will be invalidated and the simulated payment refunded.','Cancel booking')) return
    try{await api('/bookings/'+id+'/cancel','POST');location.reload()}catch(error){notice(error.message)}
  })
  if(location.hash&&$('#ticket')) $('#ticket').scrollIntoView()
}
export async function customerPage(page,id){
  if(['login','register'].includes(page)) return authPage(page)
  if(page==='seats') return seats(id)
  if(state.user?.role!=='customer'){go(signIn());return}
  if(page==='profile') return profile()
  if(page==='bookings'||page==='confirmation') return bookings(page,id)
  return checkout(page,id)
}
