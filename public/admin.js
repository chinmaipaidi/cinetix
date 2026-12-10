import { $, $$,main,dialog,esc,params,api,heading,empty,btn,image,input,select,errorBox,bindForm,notice,confirmAction,seatGrid,legend,money,clock,dateField } from './core.js'

const navigation=[['dashboard','Overview'],['movies','Movies'],['theatres','Theatres & screens'],['shows','Shows'],['seats','Seat management'],['bookings','Bookings'],['payments','Payments'],['scanner','QR scanner'],['check-ins','Check-in history'],['settings','Settings']]
const base='/admin/'
const categories=['Regular','Premium','VIP','Recliner']
function table(headers,rows){
  if(!rows.length) return empty('No records match this view.')
  return '<div class="table-wrap"><table role="table"><thead role="rowgroup"><tr role="row">'+
    headers.map(header=>'<th role="columnheader" scope="col">'+esc(header||'Actions')+'</th>').join('')+
    '</tr></thead><tbody role="rowgroup">'+rows.map(row=>'<tr role="row">'+
    row.map((cell,index)=>'<td role="cell" class="'+(!headers[index]||headers[index]==='Actions'?'table-actions':'')+
      '" data-label="'+esc(headers[index]||'Actions')+'">'+cell+'</td>').join('')+
    '</tr>').join('')+'</tbody></table></div>'
}
const txt=values=>values.map(esc)
const edit=(type,id,label='Edit')=>btn(base+type+'?edit='+id,label)
function searchable(target,render,rows,fields={}){
  const filters=Object.entries(fields)
  target.innerHTML='<form class="filters">'+input('q','Search records','','search')+filters.map(([name,values])=>select(name,({title:'Movie',show_id:'Show',show_date:'Show date',payment:'Payment status'})[name]||name[0].toUpperCase()+name.slice(1).replaceAll('_',' '),[['','All'],...values])).join('')+'</form><div data-records></div>'
  const form=$('form',target)
  const draw=()=>{
    const data=Object.fromEntries(new FormData(form))
    const q=data.q.toLowerCase().trim()
    $('[data-records]',target).innerHTML=render(rows.filter(row=>JSON.stringify(row).toLowerCase().includes(q)
      &&filters.every(([key])=>!data[key]||String(row[key])===data[key])))
  }
  form.addEventListener('input',draw)
  form.addEventListener('submit',event=>event.preventDefault())
  draw()
}
const values=(rows,key)=>[...new Set(rows.map(row=>row[key]).filter(Boolean))].sort()
const scopeFields=[
  ['theatre','Theatre',s=>s.theatre+' · '+s.city],
  ['screen','Screen',s=>s.screen],['movie','Movie',s=>s.title],
  ['date','Show date',s=>new Date(s.starts+19800000).toISOString().slice(0,10)]
]
function showSelect(rows,current){
  return scopeFields.map(([key,label,read])=>select('scope_'+key,label,[['','All'],...[...new Set(rows.map(read))].sort()])).join('')+
    select('show','Showtime',[['','Select a show'],...rows.map(s=>[s.id,s.title+' / '+s.theatre+' / '+s.screen+' / '+clock(s.starts)])],current)
}
function bindShowFilters(form,rows){
  const show=form.elements.show
  const options=[...show.options]
  for(const [key] of scopeFields) form.elements['scope_'+key].addEventListener('change',()=>{
    const current=show.value
    const matched=new Set(rows.filter(s=>scopeFields.every(([name,,read])=>{
      const value=form.elements['scope_'+name].value
      return !value||value===read(s)
    })).map(s=>String(s.id)))
    show.replaceChildren(...options.filter(option=>!option.value||matched.has(option.value)))
    show.value=matched.has(current)?current:''
  })
}
const dateTime=start=>start?new Date(start+19800000).toISOString().slice(0,16):''
const numberAttrs='step="any" required'
const schemas={
  movies:{fields:[['title','Title'],['genre','Genre'],['language','Language'],['duration','Duration (min)','number'],['certification','Certification'],['rating','Rating out of 10','number'],
    ['release_date','Release date','date'],['director','Director'],['cast','Cast'],['trailer','Trailer URL','url']],images:['poster','backdrop']},
  theatres:{fields:[['name','Name'],['address','Full address'],['city','City'],['area','Area'],['pin','PIN code'],['state','State'],['lat','Latitude','number'],['lon','Longitude','number'],
    ['contact','Contact'],['facilities','Facilities']],images:['image']},
  screens:{fields:[['name','Name'],['number','Screen number','number']],images:[]}
}
const theatreUrl=id=>'/admin/theatres?theatre='+encodeURIComponent(id)
async function theatreScreens(section){
  const [theatres,screens]=await Promise.all([api('/admin/theatres'),api('/admin/screens')])
  const theatre=theatres.find(row=>String(row.id)===params.get('theatre'))
  if(!theatre){
    section.innerHTML=empty('Choose a theatre to manage its screens.')+btn('/admin/theatres','All theatres')
    return
  }
  if(params.has('screen')) return entity('screens',section,theatre)
  const rows=screens.filter(screen=>screen.theatre_id===theatre.id)
  section.innerHTML='<div class="row spread"><div><h2>'+esc(theatre.name)+'</h2><p class="muted">'+esc(theatre.city)+' · '+esc(theatre.area)+'</p></div>'+
    '<div class="row">'+btn('/admin/theatres?edit='+theatre.id,'Theatre settings')+
    btn(theatreUrl(theatre.id)+'&screen=new','Add screen','primary')+'</div></div>'+
    table(['Screen','Number','Actions'],rows.map(screen=>[
      ...txt([screen.name,screen.number]),'<div class="row">'+
      btn(theatreUrl(theatre.id)+'&screen='+screen.id,'Screen settings')+
      btn('/admin/layout?screen='+screen.id,'Edit layout')+'</div>'
    ]))+btn('/admin/theatres','All theatres')
}
async function entity(page,section,theatre=null){
  const schema=schemas[page]
  const rows=await api(base+page)
  const editing=params.get(theatre?'screen':'edit')
  if(editing){
    const record=rows.find(r=>String(r.id)===editing&&(!theatre||r.theatre_id===theatre.id))||{}
    if(theatre&&editing!=='new'&&!record.id){
      section.innerHTML=empty('This screen does not belong to the selected theatre.')+btn(theatreUrl(theatre.id),'Back to screens')
      return
    }
    const theatres=page==='screens'&&!theatre?await api('/admin/theatres'):[]
    const back=theatre?theatreUrl(theatre.id):base+page
    const headingText=theatre?(record.id?'Screen settings':'Add screen'):(record.id?'Edit record':'Add record')
    section.innerHTML='<div class="panel stack"><h2>'+headingText+'</h2>'+
      (theatre?'<p class="muted">'+esc(theatre.name)+' · '+esc(theatre.city)+'</p>':'')+
      '<form id="entity" class="stack">'+errorBox()+
      '<div class="form-grid">'+schema.fields.map(([key,label,type])=>input(key,label,record[key],type,type==='number'?numberAttrs:['trailer','contact'].includes(key)?'':'required')).join('')+
      (page==='screens'&&!theatre?select('theatre_id','Theatre',theatres.map(t=>[t.id,t.name+' · '+t.city]),record.theatre_id):'')+
      (page==='movies'?select('status','Status',[['now','Now showing'],['soon','Coming soon'],['archived','Archived']],record.status):
        page==='theatres'?select('archived','Status',[[0,'Active'],[1,'Archived']],record.archived):'')+'</div>'+
      (page==='movies'?'<label>Description<textarea name="description" required>'+esc(record.description)+'</textarea></label>':'')+
      '<div class="form-grid">'+schema.images.map(key=>'<div><div data-preview="'+key+'">'+image(record[key],'Current '+key,'preview')+'</div><label>'+key+'<input type="file" accept="image/jpeg,image/png,image/webp" name="'+key+'"></label>'+
      (record[key]?'<label class="row"><input type="checkbox" name="remove_'+key+'"> Remove current image</label>':'')+'</div>').join('')+'</div>'+
      '<div class="row"><button class="primary">Save record</button>'+btn(back,'Back')+(page==='theatres'&&record.id?btn(theatreUrl(record.id),'Manage screens'):'')+(record.id&&page!=='screens'?'<button type="button" id="archive" class="danger">'+(page==='movies'?'Delete or archive':'Archive theatre')+'</button>':'')+'</div></form></div>'
    for(const field of schema.images) $('input[name='+field+']').onchange=event=>{
      const file=event.target.files[0]
      if(!file) return
      const url=URL.createObjectURL(file)
      const node=$('[data-preview='+field+']')
      node.innerHTML=image(url,'Selected '+field,'preview')
      $('img',node).onload=()=>URL.revokeObjectURL(url)
    }
    bindForm($('#entity'),async data=>{
      for(const [key,,type] of schema.fields) if(type==='number') data[key]=Number(data[key])
      for(const key of ['theatre_id','archived']) if(key in data) data[key]=Number(data[key])
      for(const key of schema.images){
        const file=data[key]
        data[key]=data['remove_'+key]?'':record[key]||''
        if(file.size){
          const upload=new FormData()
          upload.set('image',file)
          data[key]=(await api('/admin/image','POST',upload)).path
        }
      }
      if(theatre) data.theatre_id=theatre.id
      await api(base+page+(record.id?'/'+record.id:''),record.id?'PUT':'POST',data)
      location.assign(back)
    })
    $('#archive')?.addEventListener('click',async()=>{
      if(!await confirmAction('Remove this record?','Upcoming schedules and booking history determine whether this record can be removed.','Remove record')) return
      try{await api(base+page+'/'+record.id,'DELETE');location.assign(base+page)}catch(error){notice(error.message)}
    })
    return
  }
  section.innerHTML='<div class="row">'+edit(page,'new','Add '+page.slice(0,-1))+'</div><div id="records"></div>'
  if(page==='movies') searchable($('#records'),data=>table(['Poster','Title','Genre','Language','Release','Status','Actions'],data.map(m=>[
    image(m.poster),...txt([m.title,m.genre,m.language,m.release_date,m.status]),edit(page,m.id)])),rows,{status:values(rows,'status'),language:values(rows,'language')})
  if(page==='theatres') searchable($('#records'),data=>table(['Theatre','Location','PIN code','Status','Actions'],data.map(t=>[
    ...txt([t.name,t.city+' · '+t.area,t.pin,t.archived?'Archived':'Active']),
    '<div class="row">'+btn(theatreUrl(t.id),'Manage screens')+edit(page,t.id,'Settings')+'</div>'])),rows,{city:values(rows,'city')})
  if(page==='screens'){
    const theatres=await api('/admin/theatres')
    searchable($('#records'),data=>table(['Screen','Theatre','Actions'],data.map(s=>[
      ...txt([s.name,theatres.find(t=>t.id===s.theatre_id)?.name]),'<div class="row">'+edit(page,s.id)+btn('/admin/layout?screen='+s.id,'Edit layout')+'</div>'])),rows)
  }
}
async function layout(section){
  const id=params.get('screen')
  const screens=await api('/admin/screens')
  const screen=screens.find(s=>String(s.id)===id)
  if(!screen){section.innerHTML=empty('Choose a theatre and screen to edit its layout.')+btn('/admin/theatres','Theatres & screens');return}
  let seats=(await api('/admin/screens/'+id+'/layout')).map((s,i)=>({...s,id:i+1}))
  let localId=seats.length
  let picked=new Set()
  section.innerHTML='<div class="stack">'+btn(theatreUrl(screen.theatre_id),'Back to theatre screens')+'<h2>'+esc(screen.name)+'</h2><p class="muted">The live preview shows the layout used for newly scheduled shows. Leave gaps in column numbers for aisles.</p>'+
    '<div id="layout-preview"></div><div class="panel stack"><form id="add-row" class="form-grid">'+
    input('row','Row label','','text','required pattern="[A-Z]{1,3}"')+input('y','Row position (0–79)',0,'number','required min="0" max="79"')+
    input('count','Number of seats',10,'number','required min="1" max="60"')+input('x','Starting column (0–79)',0,'number','required min="0" max="79"')+
    '<div class="row"><button>Add row or seat</button></div>'+errorBox()+'</form><hr class="rule">'+
    '<form id="bulk" class="form-grid">'+select('category','Seat category',categories)+input('price','Price per seat (₹)',180,'number','required min="0" max="5000" step=".01"')+
    select('accessible','Wheelchair access',[['0','Standard'],['1','Accessible']])+input('label','Rename a single seat','','text','pattern="[A-Z]{1,3}[1-9][0-9]{0,2}"')+
    '<div class="row"><button>Apply to selection</button><button type="button" id="remove-seats">Remove selected</button><button type="button" id="save-layout" class="primary">Save layout</button></div>'+errorBox()+'</form></div></div>'
  const preview=$('#layout-preview')
  const draw=()=>{preview.innerHTML=seatGrid(seats,picked,true)+'<p class="muted">'+seats.length+' seats · '+picked.size+' selected</p>'}
  preview.onclick=event=>{
    const button=event.target.closest('[data-seat]')
    if(!button)return
    const seat=Number(button.dataset.seat)
    if(picked.has(seat))picked.delete(seat);else picked.add(seat)
    draw()
    preview.querySelector('[data-seat="'+seat+'"]')?.focus({preventScroll:true})
  }
  bindForm($('#add-row'),data=>{
    const y=Number(data.y),x=Number(data.x),n=Number(data.count)
    const row=seats.filter(s=>s.row===data.row)
    const start=Math.max(0,...row.map(s=>Number(s.label.slice(s.row.length))))
    if(x+n>80||seats.some(s=>s.y===y&&s.x>=x&&s.x<x+n)) throw new Error('Choose unused coordinates.')
    if(row.some(s=>s.y!==y)||seats.some(s=>s.y===y&&s.row!==data.row)) throw new Error('Each row label needs its own row position.')
    const added=Array.from({length:n},(_,i)=>({id:++localId,label:data.row+(start+i+1),row:data.row,x:x+i,y,category:'Regular',price:18000,accessible:0}))
    seats.push(...added)
    picked=new Set(added.map(s=>s.id))
    draw()
  })
  bindForm($('#bulk'),data=>{
    if(!picked.size)throw new Error('Select the seats to update.')
    if(data.label&&picked.size!==1)throw new Error('Select exactly one seat to rename it.')
    if(data.label&&seats.some(s=>!picked.has(s.id)&&s.label===data.label))throw new Error('That seat label is already in use.')
    for(const seat of seats.filter(s=>picked.has(s.id))){
      if(data.label&&!data.label.startsWith(seat.row))throw new Error('The new label must start with '+seat.row+'.')
      Object.assign(seat,{label:data.label||seat.label,category:data.category,price:Math.round(Number(data.price)*100),accessible:Number(data.accessible)})
    }
    draw()
  })
  $('#remove-seats').onclick=()=>{seats=seats.filter(s=>!picked.has(s.id));picked.clear();draw()}
  $('#save-layout').onclick=async()=>{
    try{await api('/admin/screens/'+id+'/layout','PUT',{seats});notice('Layout saved. Existing shows retain their seat maps.')}catch(error){notice(error.message)}
  }
  draw()
}
async function shows(section){
  const [rows,movies,screens,theatres]=await Promise.all(['shows','movies','screens','theatres'].map(p=>api(base+p)))
  const editing=params.get('edit')
  if(editing){
    const row=rows.find(s=>String(s.id)===editing)||{}
    const seats=row.id?await api('/admin/shows/'+row.id+'/seats'):[]
    const prices=Object.fromEntries(categories.map(category=>{
      const distinct=[...new Set(seats.filter(seat=>seat.category===category).map(seat=>seat.price))]
      return [category,distinct.length===1?distinct[0]/100:'']
    }))
    section.innerHTML='<form class="panel stack" id="show-editor">'+errorBox()+'<div class="form-grid">'+
      select('movie_id','Movie',movies.filter(m=>m.status!=='archived').map(m=>[m.id,m.title]),row.movie_id)+
      select('screen_id','Screen',screens.map(s=>[s.id,(theatres.find(t=>t.id===s.theatre_id)?.city||'')+' / '+(theatres.find(t=>t.id===s.theatre_id)?.name||'')+' / '+s.name]),row.screen_id)+
      input('starts','Starts (IST)',dateTime(row.starts),'datetime-local','required')+input('language','Language',row.language,'text','required')+
      categories.map(label=>input(label,label+' override (₹)',prices[label],'number','min="0" max="5000" step=".01"')).join('')+
      '</div><p class="muted">End time includes the film duration and a 20-minute cleaning interval.</p><div class="row"><button class="primary">Save show</button>'+btn('/admin/shows','Back')+
      (row.id?'<button type="button" class="danger" id="cancel-show">Cancel show</button>':'')+'</div></form>'
    bindForm($('#show-editor'),async data=>{
      const prices=Object.fromEntries(categories.filter(key=>data[key]!=='').map(key=>[key,Math.round(Number(data[key])*100)]))
      await api('/admin/shows'+(row.id?'/'+row.id:''),row.id?'PUT':'POST',
        {movie_id:Number(data.movie_id),screen_id:Number(data.screen_id),starts:Date.parse(data.starts+':00+05:30'),language:data.language,prices})
      location.assign('/admin/shows')
    })
    $('#cancel-show')?.addEventListener('click',async()=>{
      if(!await confirmAction('Cancel this show?','All bookings will be cancelled, payments refunded in the simulator, and associated tickets invalidated.','Cancel show'))return
      try{await api('/admin/shows/'+row.id+'/cancel','POST');location.assign('/admin/shows')}catch(error){notice(error.message)}
    })
    return
  }
  section.innerHTML=edit('shows','new','Schedule show')+'<div id="records"></div>'
  searchable($('#records'),data=>table(['Film','Theatre / screen','Starts (IST)','Seats','Status','Actions'],data.map(s=>[
    ...txt([s.title,s.theatre+' / '+s.screen,clock(s.starts),s.available+' open / '+s.booked+' booked / '+s.locked+' held / '+s.blocked+' blocked',s.status]),
    '<div class="row">'+edit('shows',s.id)+btn('/admin/seats?show='+s.id,'Seats')+'</div>'])),rows,{theatre:values(rows,'theatre'),status:values(rows,'status')})
}
async function seatManagement(section){
  const shows=await api('/admin/shows')
  const id=params.get('show')
  section.innerHTML='<div class="stack"><form class="filters">'+showSelect(shows,id)+'<button class="primary">Open map</button></form>'+
    '<div id="admin-seat-map"></div><div id="seat-inspection"></div><div class="row" id="availability-actions" hidden>'+
    ['block','unblock','maintenance','restore'].map(action=>'<button data-action="'+action+'">'+({block:'Block seats',unblock:'Unblock seats',maintenance:'Mark maintenance',restore:'Restore maintenance'})[action]+'</button>').join('')+'</div></div>'
  bindShowFilters($('form',section),shows)
  if(!id) return
  const map=$('#admin-seat-map')
  const picked=new Set()
  let seats
  const refresh=async()=>{
    seats=await api('/admin/shows/'+id+'/seats')
    draw()
  }
  function draw(){
    const room=$('.room',map)
    const scroll=room?.scrollLeft||0
    const focus=document.activeElement?.dataset.seat
    map.innerHTML=legend+seatGrid(seats,picked,true)+'<p class="muted">'+['available','booked','locked','blocked','maintenance'].map(state=>seats.filter(s=>s.state===state).length+' '+state).join(' · ')+'</p>'
    $('.room',map).scrollLeft=scroll
    if(focus) map.querySelector('[data-seat="'+focus+'"]')?.focus({preventScroll:true})
    $('#seat-inspection').innerHTML=[...picked].map(id=>seats.find(s=>s.id===id)).filter(Boolean).map(s=>
      '<p class="panel"><strong>'+esc(s.label+' · '+s.category+' · '+money(s.price)+' · '+s.state)+'</strong>'+
      (s.customer?' · '+esc(s.customer):'')+(s.booking?' · <a href="/admin/bookings?id='+esc(s.booking)+'">'+esc(s.booking)+'</a>':'')+
      (s.ticket?' · '+esc(s.ticket)+(s.checked?' · Checked in':' · Unused'):'')+(s.state==='locked'&&s.expires?' · Until '+clock(s.expires):'')+'</p>').join('')
  }
  const actions=$('#availability-actions')
  actions.hidden=false
  actions.onclick=async event=>{
    const button=event.target.closest('[data-action]')
    if(!button||!picked.size)return
    button.disabled=true
    try{
      await api('/admin/shows/'+id+'/seats','PUT',{ids:[...picked],action:button.dataset.action})
      picked.clear()
      await refresh()
      notice('Seat availability updated.')
    }catch(error){notice(error.message)}
    finally{button.disabled=false}
  }
  map.onclick=event=>{
    const button=event.target.closest('[data-seat]')
    if(!button)return
    const seat=Number(button.dataset.seat)
    if(picked.has(seat))picked.delete(seat);else picked.add(seat)
    draw()
  }
  await refresh()
  setInterval(()=>refresh().catch(error=>notice(error.message)),5000)
}
const bookingTable=rows=>table(['Booking','Customer','Film / venue','Show','Seats','Status','Amount',''],rows.map(b=>[
  ...txt([b.id,b.customer+' · '+b.email,b.title+' / '+b.theatre,clock(b.starts),b.seats.map(s=>s.label).join(', '),b.status,money(b.subtotal+b.fee)]),btn('/admin/bookings?id='+b.id,'Inspect')]))
const checkInTable=rows=>table(['Result','Ticket','Booking','Movie','Theatre / screen','Show','Seat','Staff','Checked at'],rows.map(c=>txt(
  [c.result,c.ticket_id,c.booking_id,c.title,c.theatre+' / '+c.screen,clock(c.starts),c.label,c.staff,clock(c.created)])))
async function records(page,section){
  const id=params.get('id')
  if(page==='bookings'&&id){
    const b=await api('/admin/bookings/'+id)
    section.innerHTML='<div class="stack"><h2>'+esc(b.title)+'</h2><p>'+esc(b.customer+' · '+b.email)+'</p><p>'+esc(b.theatre+' · '+b.screen)+' · '+clock(b.starts)+'</p>'+
      '<p>'+esc(b.id+' · '+b.status)+' · '+money(b.subtotal+b.fee)+'</p>'+
      table(['Seat','Category','Price','Ticket','Check-in'],b.seats.map(s=>txt([s.label,s.category,money(s.price),s.ticket,s.void?'Voided':s.checked?clock(s.checked):'Unused'])))+
      table(['Transaction','Method','Amount','Status'],b.payments.map(p=>txt([p.id,p.method,money(p.amount),p.status])))+
      (['pending','confirmed'].includes(b.status)?'<button id="cancel-admin" class="danger">Cancel booking</button>':'')+'</div>'
    $('#cancel-admin')?.addEventListener('click',async()=>{
      if(!await confirmAction('Cancel this booking?','Any tickets will be invalidated and the simulated payment refunded.','Cancel booking'))return
      try{await api('/admin/bookings/'+id+'/cancel','POST');location.reload()}catch(error){notice(error.message)}
    })
    return
  }
  const rows=await api(base+page)
  if(page==='bookings'){
    const bookings=rows.map(b=>({...b,payment:b.payments[0]?.status,show_date:dateField(b.starts)}))
    searchable(section,bookingTable,bookings,{theatre:values(bookings,'theatre'),show_date:values(bookings,'show_date'),
      status:values(bookings,'status'),payment:values(bookings,'payment')})
  }
  if(page==='payments') searchable(section,data=>table(['Transaction','Booking','Customer','Method','Amount','Mock status','Date'],data.map(p=>txt(
    [p.id,p.booking_id,p.customer,p.method,money(p.amount),p.status,clock(p.created)]))),rows,{status:values(rows,'status'),method:values(rows,'method')})
  if(page==='check-ins'){
    const attempts=rows.map(row=>({...row,show_date:dateField(row.starts)}))
    const shows=[...new Map(attempts.map(row=>[row.show_id,[String(row.show_id),row.title+' · '+row.theatre+' · '+clock(row.starts)]])).values()]
    searchable(section,checkInTable,attempts,{theatre:values(attempts,'theatre'),screen:values(attempts,'screen'),
      title:values(attempts,'title'),show_date:values(attempts,'show_date'),show_id:shows,result:values(attempts,'result')})
  }
}
async function scanner(section){
  const shows=(await api('/admin/shows')).filter(s=>s.status==='scheduled').sort((a,b)=>Math.abs(a.starts-Date.now())-Math.abs(b.starts-Date.now()))
  const theatres=[...new Map(shows.map(show=>[show.theatre_id,show.theatre+' · '+show.city]))]
  section.innerHTML='<div class="stack"><form id="scan-form" class="scanner-setup panel">'+errorBox()+
    '<fieldset><legend>Check-in session</legend><div class="scanner-fields">'+
    select('theatre','Theatre',[['','Choose theatre'],...theatres])+
    select('date','Show date',[['','Choose date']])+select('show','Show',[['','Choose show']])+'</div>'+
    '<p id="scan-session" class="muted" role="status">Choose a theatre, date, and show to start check-in.</p></fieldset>'+
    '<div class="scanner-tools"><div class="row"><button type="button" class="primary" id="start-camera" disabled>Start camera</button>'+
    '<button type="button" id="stop-camera" disabled>Stop camera</button>'+
    '<button type="button" id="torch" hidden>Toggle flashlight</button><select id="cameras" aria-label="Camera" hidden></select></div>'+
    '<div id="reader" hidden></div></div>'+
    '<details class="scanner-manual"><summary>Enter ticket ID manually</summary><div class="row">'+
    input('code','Ticket ID or QR token','','text','autocomplete="off"')+
    '<button id="verify-ticket" disabled>Verify ticket</button></div></details></form>'+
    '<div id="verification" aria-live="polite" tabindex="-1"></div></div>'
  let camera,processing=false,last='',lastTime=0,torch=false
  const form=$('#scan-form')
  const {theatre,date,show}=form.elements
  const scope=[theatre,date,show]
  const start=$('#start-camera'),stop=$('#stop-camera'),torchButton=$('#torch'),list=$('#cameras')
  const reader=$('#reader')
  const populate=(field,placeholder,choices,selected='')=>{
    field.replaceChildren(new Option(placeholder,''),...choices.map(([value,label])=>new Option(label,value)))
    field.value=selected
    field.disabled=!choices.length
  }
  const selectedShow=()=>shows.find(row=>String(row.id)===show.value&&String(row.theatre_id)===theatre.value&&dateField(row.starts)===date.value)
  function syncSession(){
    const session=selectedShow()
    start.disabled=!session||Boolean(camera)
    $('#verify-ticket').disabled=!session
    $('#scan-session').textContent=session?session.title+' · '+session.screen+' · '+clock(session.starts):
      'Choose a theatre, date, and show to start check-in.'
    last=''
    const result=$('#verification')
    result.replaceChildren()
    result.className=''
  }
  function updateShows(selected=''){
    const options=shows.filter(row=>String(row.theatre_id)===theatre.value&&dateField(row.starts)===date.value)
      .sort((a,b)=>a.starts-b.starts)
    populate(show,'Choose show',options.map(row=>[row.id,timeLabel(row.starts)+' · '+row.title+' · '+row.screen]),selected)
    syncSession()
  }
  function updateDates(selected='',showId=''){
    const dates=values(shows.filter(row=>String(row.theatre_id)===theatre.value).map(row=>({date:dateField(row.starts)})),'date')
    populate(date,'Choose date',dates.map(value=>[value,new Intl.DateTimeFormat('en-IN',{dateStyle:'medium',timeZone:'UTC'}).format(new Date(value))]),selected)
    updateShows(showId)
  }
  const timeLabel=starts=>new Intl.DateTimeFormat('en-IN',{timeStyle:'short',timeZone:'Asia/Kolkata'}).format(starts)
  theatre.addEventListener('change',()=>updateDates())
  date.addEventListener('change',()=>updateShows())
  show.addEventListener('change',syncSession)
  const preselected=shows.find(row=>String(row.id)===params.get('show'))
  if(preselected) theatre.value=String(preselected.theatre_id)
  updateDates(preselected?dateField(preselected.starts):'',preselected?String(preselected.id):'')
  async function verify(code){
    const session=selectedShow()
    if(!session)throw new Error('Choose the theatre, date, and show before verifying tickets.')
    if(!code?.trim())throw new Error('Enter a ticket ID or QR token.')
    if(processing)return
    processing=true
    try{
      const r=await api('/admin/verify','POST',{show:session.id,code:code.trim()})
      const result=$('#verification')
      result.className='panel '+(r.valid?'valid':'rejected')
      result.innerHTML='<h2>'+esc(r.result)+'</h2><p>'+esc(r.title+' · '+r.theatre+' · '+r.screen)+' · '+clock(r.starts)+'</p>'+
        (r.seat?'<p><strong>'+esc(r.seat+' · '+r.category)+'</strong></p><p>'+esc(r.ticket+' · '+r.booking)+'</p>':'')+
        (r.checked?'<p>Check-in '+clock(r.checked)+'</p>':'')
      form.elements.code.value=''
      result.focus({preventScroll:true})
      result.scrollIntoView({block:'nearest'})
    }finally{processing=false}
  }
  bindForm(form,data=>verify(data.code))
  const loadLibrary=()=>new Promise((resolve,reject)=>{
    if(window.Html5Qrcode){resolve();return}
    const script=document.createElement('script')
    script.src='/vendor/qr/html5-qrcode.min.js'
    script.onload=resolve
    script.onerror=()=>reject(new Error('Could not load the camera scanner.'))
    document.head.append(script)
  })
  async function startCapture(){
    if(!selectedShow()){notice('Choose the theatre, date, and show before scanning.');return}
    start.disabled=true
    scope.forEach(field=>{field.disabled=true})
    reader.hidden=false
    try{
      await loadLibrary()
      const devices=await window.Html5Qrcode.getCameras()
      if(!devices.length)throw new Error('No camera found. You can enter a ticket ID manually.')
      const picked=list.value||devices.at(-1).id
      list.innerHTML=devices.map((d,i)=>'<option value="'+esc(d.id)+'">'+esc(d.label||'Camera '+(i+1))+'</option>').join('')
      list.value=picked
      list.hidden=devices.length<2
      camera=new window.Html5Qrcode('reader')
      await camera.start(picked,{fps:8,qrbox:(width,height)=>{
        const size=Math.floor(Math.min(width,height)*.78)
        return {width:size,height:size}
      }},code=>{
        if(last===code&&Date.now()-lastTime<3500)return
        last=code
        lastTime=Date.now()
        verify(code).catch(error=>notice(error.message))
      })
      stop.disabled=false
      try{torchButton.hidden=!camera.getRunningTrackCapabilities?.().torch}catch{torchButton.hidden=true}
    }catch(error){
      try{if(camera?.isScanning)await camera.stop();camera?.clear()}catch{}
      camera=null
      reader.hidden=true
      scope.forEach(field=>{field.disabled=false})
      start.disabled=!selectedShow()
      notice('Camera unavailable. Check permissions or enter a ticket ID manually.')
    }
  }
  async function stopCapture(){
    if(camera?.isScanning)await camera.stop()
    camera?.clear()
    camera=null
    stop.disabled=true
    scope.forEach(field=>{field.disabled=false})
    start.disabled=!selectedShow()
    reader.hidden=true
    torch=false
    torchButton.hidden=true
  }
  start.onclick=startCapture
  stop.onclick=()=>stopCapture().catch(error=>notice(error.message))
  list.onchange=async()=>{try{await stopCapture();await startCapture()}catch(error){notice(error.message)}}
  torchButton.onclick=async()=>{
    try{await camera.applyVideoConstraints({advanced:[{torch:!torch}]});torch=!torch}catch(error){notice('Flashlight control is unavailable.')}
  }
}
async function dashboard(section){
  const [data,theatres]=await Promise.all([api('/admin/dashboard'+location.search),api('/admin/theatres')])
  const {stats}=data
  const format=new Intl.NumberFormat('en-IN')
  const metrics=[['Shows','Upcoming shows'],['Bookings','Confirmed bookings'],['Checked in','Check-ins'],['Revenue','Mock revenue']]
  const remaining=[['Tickets','Tickets'],['available','Available seats'],['booked','Booked seats'],['locked','Seat holds'],
    ['blocked','Blocked seats'],['maintenance','Maintenance seats'],['Movies','Movies'],['Theatres','Theatres'],['Screens','Screens']]
  const counts=items=>items.map(([key,label])=>'<div><dt>'+label+'</dt><dd>'+
    (key==='Revenue'?money(stats[key]):format.format(stats[key]))+'</dd></div>').join('')
  section.innerHTML='<form class="filters" action="/admin/dashboard">'+
    select('theatre','Theatre',[['','All theatres'],...theatres.map(t=>[t.id,t.name+' · '+t.city])],params.get('theatre'))+
    input('date','Show date',params.get('date')||'','date')+'<button class="primary">Filter overview</button></form>'+
    '<dl class="stats">'+counts(metrics)+'</dl>'+
    '<section class="overview-section"><div class="row spread"><h2>Upcoming shows</h2>'+btn('/admin/shows','View schedule')+'</div>'+
    table(['Movie','Theatre','Screen','Starts'],data.upcoming.map(s=>txt([s.title,s.theatre+' · '+s.city,s.screen,clock(s.starts)])))+'</section>'+
    '<section class="overview-section"><div class="row spread"><h2>Recent bookings</h2>'+btn('/admin/bookings','View bookings')+'</div>'+
    bookingTable(data.bookings)+'</section><details class="panel overview-details"><summary>Seat and venue totals</summary>'+
    '<dl class="overview-counts">'+counts(remaining)+'</dl></details>'+
    '<details class="panel overview-details"><summary>Recent seat activity</summary>'+
    table(['Show','Action','Seat','Time'],data.activity.map(a=>txt([a.show_id,a.action,a.details,clock(a.created)])))+'</details>'+
    '<details class="panel overview-details"><summary>Recent check-ins</summary>'+checkInTable(data.checkins)+'</details>'
}
async function settings(section){
  const data=await api('/admin/settings')
  const labels={maxSeats:'Maximum seats per booking',fee:'Booking fee (₹)',cancelMinutes:'Cancellation cutoff before show (minutes)',admissionBefore:'Admission begins before show (minutes)',admissionAfter:'Admission closes after show starts (minutes)'}
  section.innerHTML='<form class="panel stack">'+errorBox()+'<div class="form-grid">'+Object.entries(data).map(([key,value])=>input(key,labels[key],key==='fee'?value/100:value,'number','required min="0" step="'+(key==='fee'?'.01':'1')+'"')).join('')+
    '</div><button class="primary">Save policies</button></form>'
  bindForm($('form',section),async fields=>{
    const body=Object.fromEntries(Object.entries(fields).map(([key,value])=>[key,key==='fee'?Math.round(Number(value)*100):Number(value)]))
    await api('/admin/settings','PUT',body)
    notice('Booking policies saved.')
  })
}
export async function adminPage(page){
  const title=navigation.find(([key])=>key===page)?.[1]||(page==='layout'?'Seating layout':'Administration')
  const links=navigation.map(([key,label])=>'<a href="/admin/'+key+'" '+(key===page?'aria-current="page"':'')+'>'+esc(label)+'</a>').join('')
  main.innerHTML='<div class="shell admin-shell"><aside class="admin-sidebar"><details class="admin-menu" open>'+
    '<summary>Staff menu <span>'+esc(title)+'</span></summary><nav class="admin-nav" aria-label="Administration">'+
    links+'<button id="admin-logout">Sign out</button></nav></details></aside>'+
    '<div class="admin-content">'+heading(title)+'<div id="admin-view" class="stack"><p role="status">Loading '+esc(title.toLowerCase())+'…</p></div></div></div>'
  const media=matchMedia('(max-width:850px)')
  const menu=$('.admin-menu')
  menu.open=!media.matches
  media.addEventListener('change',event=>{menu.open=!event.matches})
  $('#admin-logout').onclick=async()=>{await api('/auth/logout','POST');location.assign('/login')}
  const view=$('#admin-view')
  if(page==='theatres'&&params.has('theatre'))return theatreScreens(view)
  if(schemas[page])return entity(page,view)
  if(page==='layout')return layout(view)
  if(page==='shows')return shows(view)
  if(page==='seats')return seatManagement(view)
  if(['bookings','payments','check-ins'].includes(page))return records(page,view)
  if(page==='scanner')return scanner(view)
  if(page==='settings')return settings(view)
  return dashboard(view)
}
