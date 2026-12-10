export const main=document.querySelector('#main')
export const dialog=document.querySelector('#dialog')
export const $=(selector,root=document)=>root.querySelector(selector)
export const $$=(selector,root=document)=>[...root.querySelectorAll(selector)]
export const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
export const params=new URLSearchParams(location.search)
export const parts=location.pathname.split('/').filter(Boolean)
export const state={user:null,csrf:'',location:JSON.parse(localStorage.getItem('cinetix-location')||'{}')}
export const setLocation=value=>{
  state.location=value
  localStorage.setItem('cinetix-location',JSON.stringify(value))
}
export const money=value=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:value%100?2:0,minimumFractionDigits:value%100?2:0}).format((value||0)/100)
export const day=value=>new Intl.DateTimeFormat('en-IN',{day:'numeric',month:'short',year:'numeric',timeZone:'Asia/Kolkata'}).format(new Date(value))
export const time=value=>new Intl.DateTimeFormat('en-IN',{hour:'numeric',minute:'2-digit',timeZone:'Asia/Kolkata'}).format(new Date(value))
export const clock=value=>day(value)+' · '+time(value)
export const dateField=value=>new Date(value+19800000).toISOString().slice(0,10)
export const locQuery=()=>state.location.text?{location:state.location.text}:state.location.lat!=null?{lat:state.location.lat,lon:state.location.lon}:{}
export const query=object=>new URLSearchParams(Object.entries(object).filter(([,value])=>value!==''&&value!==undefined)).toString()
export const href=(url,fields={})=>url+(query(fields)?'?'+query(fields):'')
export async function api(path,method='GET',data){
  const headers={}
  if(method!=='GET') headers['X-CSRF-Token']=state.csrf
  if(data && !(data instanceof FormData)) headers['Content-Type']='application/json'
  const response=await fetch('/api'+path,{method,headers,body:data instanceof FormData?data:data?JSON.stringify(data):undefined})
  const result=await response.json()
  if(!response.ok) throw new Error(result.error||'Request failed.')
  return result
}
export function updateSession(session){Object.assign(state,session)}
export function notice(message){
  const node=$('#notice')
  node.textContent=message
  clearTimeout(notice.timer)
  notice.timer=setTimeout(()=>{node.textContent=''},3800)
}
export const heading=(title,description='')=>'<h1>'+esc(title)+'</h1>'+(description?'<p class="muted">'+esc(description)+'</p>':'')
export const section=(content,cls='')=>'<div class="shell section '+cls+'">'+content+'</div>'
export const empty=message=>'<p class="panel muted">'+esc(message)+'</p>'
export const btn=(url,label,style='')=>'<a class="btn '+style+'" href="'+esc(url)+'">'+esc(label)+'</a>'
export const image=(url,alt='',style='')=>url?'<img class="'+style+'" alt="'+esc(alt)+'" src="'+esc(url)+'">':''
export const select=(name,label,values,current='')=>'<label class="field">'+esc(label)+'<select name="'+name+'">'+values.map(value=>{
  const [key,text]=Array.isArray(value)?value:[value,value]
  return '<option value="'+esc(key)+'" '+(String(key)===String(current)?'selected':'')+'>'+esc(text)+'</option>'
}).join('')+'</select></label>'
export const input=(name,label,value='',type='text',attrs='')=>'<label class="field">'+esc(label)+'<input name="'+name+'" type="'+type+'" value="'+esc(value)+'" '+attrs+'></label>'
export const errorBox=()=>'<p class="form-error" role="alert" tabindex="-1" data-error hidden></p>'
export function bindForm(form,handler){
  form.addEventListener('submit',async event=>{
    event.preventDefault()
    const button=event.submitter
    const error=$('[data-error]',form)
    if(error){error.hidden=true;error.textContent=''}
    const data=Object.fromEntries(new FormData(form))
    if(button) button.disabled=true
    try{await handler(data,event)}catch(err){
      if(error){error.textContent=err.message;error.hidden=false;error.focus()}
      else notice(err.message)
    }finally{if(button) button.disabled=false}
  })
}
export function confirmAction(title,message,label='Confirm'){
  dialog.innerHTML='<form method="dialog" class="stack"><h2>'+esc(title)+'</h2><p>'+esc(message)+'</p><div class="row"><button value="no" autofocus>Go back</button><button class="primary" value="yes">'+esc(label)+'</button></div></form>'
  dialog.returnValue='no'
  dialog.showModal()
  return new Promise(resolve=>dialog.addEventListener('close',()=>resolve(dialog.returnValue==='yes'),{once:true}))
}
const symbols={
  back:'<path d="M19 12H5m7-7-7 7 7 7" stroke-linecap="round" stroke-linejoin="round"/>',
  forward:'<path d="M5 12h14m-7-7 7 7-7 7" stroke-linecap="round" stroke-linejoin="round"/>',
  external:'<path d="M13 5h6v6m0-6-9 9M19 13v6H5V5h6" stroke-linecap="round" stroke-linejoin="round"/>',
  search:'<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  pin:'<path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2"/>'
}
export const icon=name=>'<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">'+symbols[name]+'</svg>'
export function seatGrid(seats,chosen=new Set(),isAdmin=false){
  const cols=Math.max(0,...seats.map(s=>s.x))+1
  const rows=[...new Set(seats.map(s=>s.y))].sort((a,b)=>a-b)
  const width=matchMedia('(max-width:600px)').matches?44:36
  const codes={locked:'L',booked:'B',blocked:'×',maintenance:'M',selected:'✓'}
  return '<div class="room"><div class="screen-line">Screen</div><div class="seat-grid" style="grid-template-columns:25px repeat('+cols+','+width+'px)">'+rows.map((y,i)=>{
    const row=seats.filter(s=>s.y===y)
    return '<span style="grid-row:'+(i+1)+';grid-column:1" class="muted row-label">'+esc(row[0].row)+'</span>'+row.map(s=>{
      const picked=chosen.has(s.id)||s.state==='selected',status=picked?'selected':s.state||'available'
      const label=s.label+', '+s.category+', '+money(s.price)+', '+status+(s.accessible?', wheelchair accessible':'')
      return '<button type="button" class="seat '+esc(s.category.toLowerCase())+' '+status+'" style="grid-row:'+(i+1)+';grid-column:'+(s.x+2)+'" data-seat="'+s.id+'" aria-label="'+esc(label)+'" title="'+esc(label)+'" aria-pressed="'+picked+'" '+(!isAdmin&&!['available','selected'].includes(status)?'disabled':'')+'>'+esc(s.label)+(codes[status]||s.accessible?'<small aria-hidden="true">'+(codes[status]||'W')+'</small>':'')+'</button>'
    }).join('')
  }).join('')+'</div></div>'
}
export const legend='<p class="muted seat-legend">Available · ✓ Selected · L Held · B Booked · × Blocked · M Maintenance · W Wheelchair accessible</p>'
export const unique=values=>[...new Set(values)].sort()
