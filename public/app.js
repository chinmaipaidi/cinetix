import { $,main,dialog,esc,parts,params,state,setLocation,api,updateSession,notice,heading,section,empty,btn,icon,bindForm,input,errorBox } from './core.js'
import { discovery } from './discovery.js'
import { customerPage } from './customer.js'
import { adminPage } from './admin.js'

const page=parts[0]||'home'
const admin=page==='admin'
const brand='<a class="brand" href="'+(admin?'/admin':'/')+'" aria-label="'+(admin?'CINÉTIX staff overview':'CINÉTIX home')+'"><span class="brand-mark" aria-hidden="true"></span>CINÉTIX</a>'
const links=[['/','Home'],['/movies','Movies'],['/theatres','Theatres'],['/bookings','My Bookings']]
function masthead(){
  $('#header').innerHTML='<div class="mast shell">'+brand+(admin?'<span class="muted">Cinema operations</span>':'<nav aria-label="Main navigation">'+links.map(([url,label])=>'<a href="'+url+'" '+(location.pathname===url?'aria-current="page"':'')+'>'+label+'</a>').join('')+'</nav>')+
    '<div class="tools">'+(!admin?'<a class="btn text-btn" href="/search" aria-label="Search">'+icon('search')+'</a><button class="text-btn" id="location">'+icon('pin')+esc(state.location.text||(state.location.lat!=null?'Nearby':'Location'))+'</button>':'')+
    (admin?'':state.user?btn(state.user.role==='admin'?'/admin':'/profile',state.user.role==='admin'?'Admin dashboard':'Profile'):btn('/login','Sign in'))+'</div></div>'
  $('#location')?.addEventListener('click',locationDialog)
  $('#footer').innerHTML='<div class="shell row spread"><span>CINÉTIX</span><small>Demonstration cinema listings</small></div>'
}
async function locationDialog(){
  dialog.innerHTML='<form id="location-form" class="stack"><div class="row spread"><h2>Your location</h2><button type="button" id="close-location" aria-label="Close location selector">×</button></div>'+
    input('place','City, area, or PIN code',state.location.text,'search','list="places" autocomplete="off"')+'<datalist id="places"></datalist>'+
    '<div class="row"><button class="primary">Apply location</button><button type="button" id="geolocate">Use my location</button></div>'+errorBox()+'</form>'
  dialog.showModal()
  $('#close-location').onclick=()=>dialog.close()
  bindForm($('#location-form'),data=>{setLocation(data.place.trim()?{text:data.place.trim()}:{});location.reload()})
  $('#geolocate').onclick=()=>{
    if(!navigator.geolocation){notice('Location is unavailable. Enter your city or PIN code.');return}
    $('#geolocate').disabled=true
    navigator.geolocation.getCurrentPosition(position=>{
      setLocation({lat:position.coords.latitude,lon:position.coords.longitude})
      location.assign('/theatres')
    },()=>{
      const error=$('[data-error]',dialog)
      error.textContent='Location access is unavailable. Enter your city, area, or PIN code.'
      error.hidden=false
      error.focus()
      $('#geolocate').disabled=false
    },{timeout:9000,maximumAge:300000})
  }
  try {
    const locations=await api('/locations')
    if($('#places')) $('#places').innerHTML=locations.flatMap(r=>[r.city,r.area,r.pin]).map(place=>'<option value="'+esc(place)+'">').join('')
  }catch(error){notice(error.message)}
}
try{
  updateSession(await api('/auth/me'))
  masthead()
  if(admin) await adminPage(parts[1]||'dashboard')
  else if(['home','movies','theatres','search'].includes(page)) await discovery(page,parts[1])
  else await customerPage(page,parts[1])
}catch(error){
  main.innerHTML=section(heading('Something went wrong')+empty(error.message)+btn('/','Back to home'))
}
