import { $,main,esc,params,api,heading,section,empty,btn,image,select,input,locQuery,href,money,day,time,dateField,unique,icon } from './core.js'

export const poster=(movie,linked=true)=>'<'+(linked?'a href="/movies/'+movie.id+'" aria-label="'+esc(movie.title)+' details"':'div')+' class="poster">'+image(movie.poster)+(movie.poster?.startsWith('/art/')||!movie.poster?'<span>'+esc(movie.title)+'</span>':'')+'</'+(linked?'a':'div')+'>'
export const movieMeta=movie=>[movie.genre,movie.language,movie.duration+' min',movie.rating?'★ '+Math.round(movie.rating*10)/10:''].filter(Boolean).join(' · ')
function cards(rows){
  if(!rows.length) return empty('No matching movies.')
  return '<div class="posters">'+rows.map(movie=>{
    const details='/movies/'+movie.id
    const action=movie.shows
      ? '<a class="book" href="'+details+'#shows">Book tickets '+icon('forward')+'</a>'
      : '<a class="book" href="'+details+'">View details '+icon('forward')+'</a>'
    return '<article class="movie">'+poster(movie)+'<div class="film-info"><h3><a href="'+details+'">'+esc(movie.title)+'</a></h3>'+
      '<p class="meta minor">'+esc([movie.genre,movie.language,movie.duration+' min',movie.rating?'★ '+Math.round(movie.rating*10)/10:''].filter(Boolean).join(' · '))+'</p>'+
      (movie.status==='soon'?'<p class="minor">Opens '+day(movie.release_date)+'</p>':'')+action+'</div></article>'
  }).join('')+'</div>'
}
function featuredFilm(movie){
  return '<div class="shell feature-shell"><section class="feature">'+image(movie.backdrop||movie.poster,'','feature-art')+
    '<div class="feature-copy"><p class="eyebrow">Featured film</p><h1>'+esc(movie.title)+'</h1>'+
    '<p class="feature-meta">'+esc(movieMeta(movie))+'</p><p class="feature-description">'+esc(movie.description)+'</p>'+
    '<div class="row">'+(movie.shows?btn('/movies/'+movie.id+'#shows','Book tickets','primary'):'')+
    btn('/movies/'+movie.id,'View details')+'</div></div></section></div>'
}
function programSection(title,url,action,body,style=''){
  return section('<div class="program-heading"><h2>'+title+'</h2>'+'<a class="btn section-link" href="'+esc(url)+'">'+esc(action)+icon('forward')+'</a>'+'</div>'+body,'program '+style)
}
function hero(m,details=false){
  return '<section class="hero '+(details?'details':'')+'">'+image(m.backdrop||m.poster,'','hero-art')+'<div class="shell '+(details?'side':'')+'">'+(details?poster(m,false):'')+'<div>'+
    '<p class="eyebrow">'+(details?esc(m.status==='soon'?'Coming soon':'Movie details'):'Featured film')+'</p><h1>'+esc(m.title)+'</h1>'+
    '<p class="meta">'+esc(movieMeta(m))+(details?' · '+esc(m.certification):'')+'</p><p>'+esc(m.description)+'</p>'+
    (!details?'<div class="row">'+(m.shows?btn('/movies/'+m.id+'#shows','Book tickets','primary'):'')+btn('/movies/'+m.id,'View details')+'</div>':'')+'</div></div></section>'
}
function theatreListing(t,filters=null){
  const detail=href('/theatres/'+t.id,filters||{})+(t.shows.length?'#shows':'')
  const titles=unique(t.shows.map(s=>s.title))
  const prices=t.shows.map(s=>s.low).filter(p=>p!==null)
  return '<article class="listing">'+image(t.image,'','theatre-img')+'<div><h3><a href="'+esc(detail)+'">'+esc(t.name)+'</a></h3><p class="muted">'+esc(t.address)+(t.distance!==null?' · '+t.distance+' km straight-line':'')+'</p>'+
    '<p class="minor">'+t.screens+' screens'+(prices.length?' · From '+money(Math.min(...prices)):'')+'</p>'+
    (titles.length&&!filters?'<p class="minor muted">'+esc(titles.join(' · '))+'</p>':'')+
    (filters&&t.shows.length?'<p class="minor muted">'+t.shows.length+' matching '+(t.shows.length===1?'showtime':'showtimes')+'</p>'+
      '<div class="showtimes theatre-previews">'+t.shows.slice(0,4).map(show=>showButton(show,true)).join('')+'</div>':'')+
    btn(detail,'View theatre')+'</div></article>'
}
function showButton(show,preview=false){
  const label=show.available===0?'Sold out':show.available<=Math.max(4,show.capacity*.15)?'Almost full':'Available'
  const price=show.low===show.high?money(show.low):money(show.low)+'–'+money(show.high)
  const body=(preview?'<span class="show-film">'+esc(show.title)+'</span><small class="show-day">'+day(show.starts)+' · '+esc(show.language)+'</small>':'')+
    '<strong>'+time(show.starts)+'</strong><span class="show-price">'+price+'</span>'+
    '<small>'+esc(show.screen)+' · '+label+'</small>'
  return show.available
    ? '<a class="btn show-option" href="/seats/'+show.id+'">'+body+'</a>'
    : '<button class="show-option" disabled>'+body+'</button>'
}
function showList(shows,mode){
  if(!shows.length) return empty('No scheduled shows for this selection.')
  const groups=Map.groupBy(shows,show=>mode==='movie'?show.theatre_id:show.movie_id)
  return '<div class="venue-list">'+[...groups.values()].map(list=>{
    const show=list[0]
    const title=mode==='movie'?show.theatre:show.title
    const detail=mode==='movie'?show.address:show.language
    return '<article class="venue"><div class="venue-info"><h3>'+esc(title)+'</h3><p>'+esc(detail)+'</p></div>'+
      '<div class="showtimes" aria-label="Showtimes at '+esc(title)+'">'+list.map(show=>showButton(show)).join('')+'</div></article>'
  }).join('')+'</div>'
}
const current=key=>params.get(key)||''
function dateList(shows){
  const dates=unique(shows.map(s=>dateField(s.starts)))
  const selected=dates.includes(current('date'))?current('date'):dates[0]
  return [dates,selected]
}
function datesBar(dates,selected,venue){
  if(!dates.length) return ''
  const weekday=new Intl.DateTimeFormat('en-IN',{weekday:'short',timeZone:'UTC'})
  const shortDate=new Intl.DateTimeFormat('en-IN',{day:'numeric',month:'short',timeZone:'UTC'})
  return '<nav class="show-dates" aria-label="Show dates">'+dates.map(date=>{
    const url=href(location.pathname,{...Object.fromEntries(params),venue,date})+'#shows'
    const value=new Date(date)
    return '<a class="btn date-option'+(date===selected?' primary':'')+'" href="'+esc(url)+'" '+
      (date===selected?'aria-current="date"':'')+'><small>'+weekday.format(value)+'</small><strong>'+shortDate.format(value)+'</strong></a>'
  }).join('')+'</nav>'
}
function bookingShowtimes(shows,mode){
  const theatres=new Map(shows.map(show=>[String(show.theatre_id),show.theatre+' · '+show.city]))
  const venue=mode==='movie'&&theatres.has(current('venue'))?current('venue'):''
  const filtered=venue?shows.filter(show=>String(show.theatre_id)===venue):shows
  const [dates,date]=dateList(filtered)
  const location=locQuery()
  const venueFilter=mode==='movie'&&theatres.size>1
    ? '<form class="venue-filter" action="'+esc(window.location.pathname)+'#shows">'+
      (date?'<input type="hidden" name="date" value="'+esc(date)+'">':'')+
      select('venue','Theatre',[['','All theatres'],...theatres],venue)+'<button type="submit">Apply</button></form>'
    : ''
  return section('<div id="shows" class="booking-showtimes"><div class="booking-heading"><div><h2>Showtimes</h2>'+
    '<p class="muted">'+(mode==='movie'?'Choose a theatre and showtime to pick your seats.':'Choose a showtime to pick your seats.')+'</p></div>'+
    (mode==='movie'?'<button id="booking-location" class="location-change">Location: '+esc(location.location||(location.lat!=null?'Nearby':'All locations'))+'</button>':'')+'</div>'+
    '<div class="booking-filters">'+datesBar(dates,date,venue)+venueFilter+'</div>'+
    showList(filtered.filter(show=>dateField(show.starts)===date),mode)+'</div>')
}
function connectTheatreSuggestions(){
  for(const field of main.querySelectorAll('.theatre-filters input[list]')){
    const source=field.list
    const choices=[...source.options].map(option=>option.value)
    const wrapper=document.createElement('div')
    wrapper.className='filter-combo'
    const menu=document.createElement('div')
    menu.className='filter-combo-options'
    menu.id=source.id+'-options'
    menu.setAttribute('role','listbox')
    menu.setAttribute('aria-label',field.labels[0].textContent.trim())
    menu.hidden=true
    const toggle=document.createElement('button')
    toggle.type='button'
    toggle.className='filter-combo-toggle'
    toggle.setAttribute('aria-label','Show '+field.labels[0].textContent.trim().toLowerCase()+' suggestions')
    toggle.setAttribute('aria-controls',menu.id)
    toggle.setAttribute('aria-expanded','false')
    field.removeAttribute('list')
    field.setAttribute('role','combobox')
    field.setAttribute('aria-autocomplete','list')
    field.setAttribute('aria-controls',menu.id)
    field.setAttribute('aria-expanded','false')
    field.before(wrapper)
    wrapper.append(field,toggle,menu)
    let active=-1
    function close(){
      menu.hidden=true
      field.setAttribute('aria-expanded','false')
      toggle.setAttribute('aria-expanded','false')
      field.removeAttribute('aria-activedescendant')
      active=-1
    }
    function choose(option){
      field.value=option.textContent
      close()
      field.focus()
    }
    function show(term=''){
      const matches=choices.filter(choice=>choice.toLowerCase().includes(term.trim().toLowerCase()))
      menu.replaceChildren(...matches.map((choice,index)=>{
        const option=document.createElement('div')
        option.id=menu.id+'-'+index
        option.setAttribute('role','option')
        option.setAttribute('aria-selected','false')
        option.textContent=choice
        return option
      }))
      active=-1
      field.removeAttribute('aria-activedescendant')
      menu.hidden=!matches.length
      field.setAttribute('aria-expanded',String(!menu.hidden))
      toggle.setAttribute('aria-expanded',String(!menu.hidden))
    }
    field.addEventListener('input',()=>show(field.value))
    toggle.addEventListener('click',()=>{
      if(menu.hidden){field.focus();show()}
      else close()
    })
    menu.addEventListener('mousedown',event=>event.preventDefault())
    menu.addEventListener('click',event=>{
      const option=event.target.closest('[role=option]')
      if(option)choose(option)
    })
    field.addEventListener('keydown',event=>{
      if(event.key==='Escape'&&!menu.hidden){event.preventDefault();close();return}
      if(event.key==='Enter'&&!menu.hidden&&active>=0){event.preventDefault();choose(menu.children[active]);return}
      if(!['ArrowDown','ArrowUp'].includes(event.key))return
      event.preventDefault()
      if(menu.hidden)show(field.value)
      if(!menu.children.length)return
      if(active>=0)menu.children[active].setAttribute('aria-selected','false')
      const next=event.key==='ArrowDown'?active+1:active<0?menu.children.length-1:active-1
      active=Math.max(0,Math.min(menu.children.length-1,next))
      const option=menu.children[active]
      option.setAttribute('aria-selected','true')
      field.setAttribute('aria-activedescendant',option.id)
      option.scrollIntoView({block:'nearest'})
    })
    wrapper.addEventListener('focusout',event=>{if(!wrapper.contains(event.relatedTarget))close()})
  }
}

export async function discovery(page,id){
  main.classList.add('discovery')
  const locationFilter=locQuery()
  if(page==='home'){
    const [movies,theatres]=await Promise.all([api(href('/movies',locationFilter)),api(href('/theatres',locationFilter))])
    const now=movies.filter(m=>m.shows>0)
    const coming=movies.filter(m=>m.status==='soon')
    const featured=now[0]||movies[0]
    main.innerHTML=(featured?featuredFilm(featured):section(heading('CINÉTIX')))+
      programSection('Now showing','/movies?status=now','All movies',cards(now.slice(0,4)))+
      programSection('Coming soon','/movies?status=soon','Browse releases',cards(coming),'upcoming')+
      programSection('Nearby theatres','/theatres','Find theatres',
        theatres.length?theatres.slice(0,3).map(t=>theatreListing(t)).join(''):empty('No theatres match your location.'))

    return
  }
  if(page==='movies'&&id){
    const m=await api(href('/movies/'+id,locationFilter))
      main.innerHTML=hero(m,true)+section('<div class="row spread"><div><p><strong>Director</strong> '+esc(m.director)+'</p><p><strong>Cast</strong> '+esc(m.cast)+'</p><p><strong>Release</strong> '+day(m.release_date)+'</p></div>'+
      (m.trailer?'<a class="btn" target="_blank" rel="noopener noreferrer" href="'+esc(m.trailer)+'">Watch trailer '+icon('external')+'</a>':'')+'</div>')+
      bookingShowtimes(m.shows,'movie')
    $('#booking-location')?.addEventListener('click',()=>$('#location')?.click())
    if(location.hash) $('#shows').scrollIntoView()
    return
  }
  if(page==='theatres'&&id){
    const detailFilters=Object.fromEntries(['movie','language','time','price'].map(key=>[key,current(key)]))
    const t=await api(href('/theatres/'+id,detailFilters))
      main.innerHTML='<section class="hero details">'+image(t.image,'','hero-art')+'<div class="shell"><p class="eyebrow">'+esc(t.city)+'</p>'+heading(t.name,t.address)+'</div></section>'+
      section('<div class="row spread"><div><h2>At this cinema</h2><p>'+esc(t.facilities)+'</p><p class="muted">'+esc(t.contact)+'</p></div><p>'+esc(t.screens.map(s=>s.name).join(' · '))+'</p></div>')+
      bookingShowtimes(t.shows,'theatre')
    if(window.location.hash==='#shows') $('#shows').scrollIntoView()
    return
  }
  if(page==='movies'){
    const fields=['q','genre','language','status','sort','location']
    const filters={...locationFilter,...Object.fromEntries(fields.filter(k=>params.has(k)).map(k=>[k,current(k)]))}
    const [all,matches]=await Promise.all([api('/movies'),api(href('/movies',filters))])
    const tabs=[['','All movies'],['now','Now showing'],['soon','Coming soon']].map(([value,label])=>{
      const url=href('/movies',{...Object.fromEntries(params),status:value})
      return '<a href="'+esc(url)+'" '+(current('status')===value?'aria-current="page"':'')+'>'+label+'</a>'
    }).join('')
    const filterCount=fields.filter(key=>!['status','sort'].includes(key)&&filters[key]).length
    main.innerHTML=section(heading('Movies')+'<nav class="catalog-tabs" aria-label="Movie availability">'+tabs+'</nav>'+
      '<div class="catalog-layout"><details class="catalog-filter-panel" open><summary>Filters'+
      (filterCount?' <span>'+filterCount+' active</span>':'')+'</summary><form class="filters catalog-filters" aria-label="Filter movies">'+
      input('q','Search movies',current('q'),'search')+'<input type="hidden" name="status" value="'+esc(current('status'))+'">'+
      select('genre','Genre',[['','All genres'],...unique(all.map(m=>m.genre))],current('genre'))+
      select('language','Language',[['','All languages'],...unique(all.map(m=>m.language))],current('language'))+
      select('sort','Sort by',[['rating','Rating'],['release','Release date']],current('sort'))+
      input('location','City, area or PIN code',filters.location||'')+'<button class="primary">Filter</button></form></details><div class="catalog-results"><p class="result-count">'+matches.length+' '+(matches.length===1?'film':'films')+'</p>'+cards(matches)+'</div></div>')
    const filterPanel=$('.catalog-filter-panel')
    const compact=matchMedia('(max-width:740px)')
    filterPanel.open=!compact.matches
    compact.addEventListener('change',event=>{filterPanel.open=!event.matches})
    return
  }
  if(page==='theatres'){
    const fields=['location','distance','movie','language','date','time','price']
    const filters={...locationFilter,...Object.fromEntries(fields.filter(k=>params.has(k)).map(k=>[k,current(k)]))}
    const filteredUrl=href('/theatres',filters)
    const [theatres,available]=await Promise.all([
      api(filteredUrl),filteredUrl==='/theatres'?null:api('/theatres')
    ])
    const venues=available||theatres
    const shows=venues.flatMap(theatre=>theatre.shows)
    const suggestions=(id,items)=>'<datalist id="'+id+'">'+unique(items.filter(Boolean)).map(item=>'<option value="'+esc(item)+'"></option>').join('')+'</datalist>'
    main.innerHTML=section(heading('Theatres','Find showtimes by city, neighbourhood or PIN code.')+'<form class="filters theatre-filters">'+
      input('location','Location',filters.location||'','search','list="theatre-locations" placeholder="e.g. Patia"')+
      suggestions('theatre-locations',venues.flatMap(theatre=>[theatre.city,theatre.area,theatre.pin]))+
      input('movie','Movie',current('movie'),'search','list="scheduled-movies" placeholder="Type a movie"')+
      suggestions('scheduled-movies',shows.map(show=>show.title))+
      input('language','Language',current('language'),'search','list="scheduled-languages" placeholder="e.g. Telugu"')+
      suggestions('scheduled-languages',shows.map(show=>show.language))+
      input('date','Date',current('date'),'date')+input('time','From time',current('time'),'time')+input('price','Maximum price (₹)',current('price'),'number','min="0" placeholder="e.g. 300"')+
      (locationFilter.lat!=null?input('distance','Distance (km)',current('distance'),'number','min="1"'):'')+
      '<div class="row theatre-filter-actions"><button class="primary">Find showtimes</button>'+btn('/theatres?location=','Clear filters')+'</div></form>'+
      '<p class="theatre-results muted">'+theatres.length+' '+(theatres.length===1?'theatre':'theatres')+' · '+
      theatres.reduce((sum,theatre)=>sum+theatre.shows.length,0)+' matching showtimes</p>'+
      (theatres.length?theatres.map(t=>theatreListing(t,filters)).join(''):empty('No theatres or showtimes match these filters.')))
    connectTheatreSuggestions()
    return
  }
  const q=current('q')
  main.innerHTML=section(heading('Search')+'<form class="filters">'+input('q','Movies, theatres, genres, languages or locations',q,'search','autofocus')+'<button class="primary">Search</button></form><div id="suggestions"></div><div id="results"></div>')
  const results=async(value,target)=>{
    if(!value.trim()){target.innerHTML='';return}
    const [movies,theatres]=await Promise.all([api(href('/movies',{q:value})),api(href('/theatres',{q:value}))])
    if(target.id==='suggestions'){
      if($('input[name=q]').value!==value) return
      target.innerHTML='<div class="row">'+[...movies.slice(0,3).map(m=>btn('/movies/'+m.id,m.title)),...theatres.slice(0,3).map(t=>btn('/theatres/'+t.id,t.name))].join('')+'</div>'
    }else target.innerHTML='<div class="stack"><h2>Movies</h2>'+cards(movies)+'<h2>Theatres</h2>'+
      (theatres.length?theatres.map(t=>theatreListing(t)).join(''):empty('No matching theatres.'))+'</div>'
  }
  await results(q,$('#results'))
  let timer
  $('input[name=q]').addEventListener('input',event=>{
    clearTimeout(timer)
    timer=setTimeout(()=>results(event.target.value,$('#suggestions')).catch(()=>{}),240)
  })
}
