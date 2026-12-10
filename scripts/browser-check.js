import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import { chromium } from 'playwright'

const base=process.env.BROWSER_TEST_URL||'http://127.0.0.1:3000'
const chrome=process.env.CHROME_PATH||(process.platform==='win32'?'C:/Program Files/Google/Chrome/Application/chrome.exe':undefined)
const browser=await chromium.launch({executablePath:chrome})
const failures=[]
const captures=[]
const results=[]
let simulatedQr,bookedShow
const create=async(width,height,permission)=>{
  const context=await browser.newContext({viewport:{width,height},geolocation:{latitude:17.432,longitude:78.405},permissions:permission?['geolocation']:[]})
  const page=await context.newPage()
  page.on('pageerror',error=>failures.push(error.message))
  return [context,page]
}
const open=async(page,path,title)=>{
  await page.goto(base+path)
  await page.getByRole('heading',{name:title,exact:true}).first().waitFor()
}
const capture=async(page,file)=>{
  await page.evaluate(()=>Promise.all([...document.images].map(img=>img.decode().catch(()=>{}))))
  await page.screenshot({path:'screenshots/'+file+'.png',animations:'disabled',timeout:15000})
  captures.push(file)
}
const layout=async page=>{
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),
    'Horizontal page overflow at '+page.viewportSize().width+'px on '+new URL(page.url()).pathname)
}
const checkedWidths=[320,360,390,768,1024,1440,1728]
async function responsive(page){
  const original=page.viewportSize()
  for(const width of checkedWidths){
    await page.setViewportSize({width,height:original.height})
    await layout(page)
  }
  await page.setViewportSize(original)
}
try{
  await fs.mkdir('screenshots',{recursive:true})
  const [desktop,home]=await create(1440,1000,true)
  await open(home,'/','The Meridian Line')
  await capture(home,'home-desktop')
  await home.keyboard.press('Tab')
  assert.equal(await home.evaluate(()=>document.activeElement.textContent),'Skip to content')
  assert.equal(await home.locator('.skip').evaluate(node=>getComputedStyle(node).outlineStyle),'solid')
  await home.keyboard.press('Enter')
  assert.equal(await home.evaluate(()=>document.activeElement.id),'main')
  await home.emulateMedia({reducedMotion:'reduce'})
  assert.equal(await home.locator('.primary').first().evaluate(node=>getComputedStyle(node).transitionDuration),'0s')
  results.push({keyboardSkipAndFocus:true,reducedMotion:true})
  await home.emulateMedia({reducedMotion:'no-preference'})
  const loaded=await home.locator('.feature-art').evaluate(node=>({url:node.src,loaded:node.complete&&node.naturalWidth>0}))
  results.push({homeImageLoaded:loaded.loaded})
  await home.getByRole('button',{name:'Location',exact:true}).click()
  await home.getByRole('button',{name:'Use my location'}).click()
  await home.getByRole('heading',{name:'Theatres',exact:true}).waitFor()
  await home.getByText('0 km straight-line',{exact:false}).first().waitFor()
  await capture(home,'theatres-desktop')
  await open(home,'/movies','Movies')
  await capture(home,'movies-desktop')
  await home.getByRole('link',{name:'Book tickets',exact:false}).first().click()
  await home.getByRole('heading',{name:'Showtimes',exact:true}).waitFor()
  await home.evaluate(()=>window.scrollTo(0,0))
  await capture(home,'movie-desktop')
  for(const width of checkedWidths){
    const [context,page]=await create(width,900,false)
    await open(page,'/','The Meridian Line')
    await layout(page)
    if(width===390)await capture(page,'home-mobile')
    await open(page,'/movies','Movies')
    await layout(page)
    if(width===390)await capture(page,'movies-mobile')
    await open(page,'/theatres','Theatres')
    await page.locator('.theatre-filter-actions').waitFor()
    await layout(page)
    await page.getByRole('link',{name:'View theatre'}).first().click()
    await page.getByRole('heading',{name:'Showtimes',exact:true}).waitFor()
    await layout(page)
    await context.close()
  }
  const [mobile,page]=await create(390,844,false)

  await page.addInitScript(()=>{
    Object.defineProperty(navigator,'geolocation',{configurable:true,value:{getCurrentPosition(ok,fail){fail({code:1,message:'Denied'})}}})
  })
  await open(page,'/','The Meridian Line')
  await page.getByRole('button',{name:'Location',exact:true}).click()
  await page.getByRole('button',{name:'Use my location'}).click()
  await page.getByRole('alert').filter({hasText:'Location access is unavailable'}).waitFor()
  await page.getByLabel('City, area, or PIN code').fill('Hyderabad')
  await page.getByRole('button',{name:'Apply location'}).click()
  await page.getByRole('link',{name:'Find theatres'}).click()
  await page.getByText('Jubilee Hills',{exact:false}).first().waitFor()
  await page.locator('.showtimes a').first().click()
  await page.getByRole('heading',{name:'Choose your seats'}).waitFor()
  await page.getByRole('link',{name:'Sign in to reserve'}).click()
  await page.getByRole('link',{name:'Create an account'}).click()
  const email='browser-'+Date.now()+'@cinetix.test'
  await page.getByLabel('Full name').fill('Browser Test')
  await page.getByLabel('Email address').fill(email)
  await page.getByLabel('Password',{exact:true}).fill('BrowserTest2026')
  await page.getByLabel('Confirm password').fill('BrowserTest2026')
  await page.getByRole('button',{name:'Create an account',exact:true}).click()
  await page.getByRole('heading',{name:'Choose your seats'}).waitFor()
  bookedShow=page.url().split('/').at(-1)
  for(let i=0;i<3;i++){
    await page.locator('.seat.available').first().click()
    await page.locator('.seat.selected').nth(i).waitFor()
  }
  await responsive(page)
  for(const [width,expected] of [[320,44],[1440,36]]){
    await page.setViewportSize({width,height:844})
    const cell=await page.locator('.seat').first().boundingBox()
    assert.equal(cell.width,expected)
  }
  await page.setViewportSize({width:390,height:844})
  assert.match(await page.locator('.seat.selected').first().getAttribute('aria-label'),/, selected(?:, wheelchair accessible)?$/)
  await capture(page,'seats-mobile')
  await page.setViewportSize({width:1440,height:1000})
  await page.reload()
  await page.locator('.seat.selected').nth(2).waitFor()
  await capture(page,'seats-desktop')
  await page.setViewportSize({width:390,height:844})
  await page.getByRole('link',{name:'Continue',exact:true}).click()
  await page.getByRole('heading',{name:'Review your booking'}).waitFor()
  await responsive(page)
  await capture(page,'checkout-mobile')
  await page.getByRole('link',{name:'Proceed to payment'}).click()
  await page.getByRole('button',{name:'Simulate failed payment'}).click()
  await page.getByRole('alert').filter({hasText:'Payment simulation failed'}).waitFor()
  await responsive(page)
  await capture(page,'payment-mobile')
  await page.getByRole('button',{name:'Simulate successful payment'}).click()
  await page.getByRole('heading',{name:'Booking confirmed'}).waitFor()
  await page.locator('.ticket img').waitFor()
  await responsive(page)
  const qr=await page.request.get(base+await page.locator('.ticket img').getAttribute('src'))
  assert.ok(qr.ok())
  simulatedQr='data:image/png;base64,'+(await qr.body()).toString('base64')
  await capture(page,'confirmation-mobile')
  await page.getByRole('heading',{name:'Admission tickets'}).waitFor()
  await page.locator('#ticket').scrollIntoViewIfNeeded()
  await page.locator('.ticket-stub img').waitFor()
  await page.getByRole('heading',{name:'Admission tickets'}).scrollIntoViewIfNeeded()
  const download=page.waitForEvent('download')
  await page.getByRole('link',{name:'Download all tickets'}).click()
  assert.match((await download).suggestedFilename(),/\.pdf$/)
  await capture(page,'ticket-mobile')
  await page.getByRole('navigation',{name:'Main navigation'}).getByRole('link',{name:'My Bookings'}).click()
  await page.getByRole('link',{name:'View booking'}).first().waitFor()
  await responsive(page)
  await capture(page,'my-bookings-mobile')
  await page.setViewportSize({width:1440,height:900})
  await capture(page,'my-bookings-desktop')
  await page.getByRole('link',{name:'View booking'}).first().click()
  await page.locator('.admission-ticket').waitFor()
  await capture(page,'ticket-desktop')
  await mobile.close()
  await desktop.close()
  const [staff,admin]=await create(1440,1000,false)
  await open(admin,'/login','Sign in')
  await admin.getByLabel('Email address').fill(process.env.DEMO_ADMIN_EMAIL||'admin@cinetix.test')
  await admin.getByLabel('Password',{exact:true}).fill(process.env.DEMO_ADMIN_PASSWORD||'AdminCinema2026')
  await admin.getByRole('button',{name:'Sign in',exact:true}).click()
  await admin.getByRole('heading',{name:'Overview',exact:true}).waitFor()
  await admin.locator('.stats').waitFor()
  await responsive(admin)
  await capture(admin,'admin-desktop')
  await open(admin,'/admin/theatres','Theatres & screens')
  await admin.getByRole('link',{name:'CINÉTIX staff overview'}).click()
  await admin.getByRole('heading',{name:'Overview',exact:true}).waitFor()
  assert.equal(new URL(admin.url()).pathname,'/admin')
  await open(admin,'/admin/theatres','Theatres & screens')
  await admin.getByRole('link',{name:'Manage screens'}).first().click()
  await admin.getByRole('heading',{name:'Theatres & screens',exact:true}).waitFor()
  await admin.getByRole('link',{name:'Add screen'}).waitFor()
  await capture(admin,'admin-theatre-screens')
  await admin.getByRole('link',{name:'Edit layout'}).first().click()
  await admin.getByRole('heading',{name:'Seating layout'}).waitFor()
  await admin.locator('.seat').first().waitFor()
  await capture(admin,'layout-desktop')
  await admin.addInitScript(qr=>{
    const media=navigator.mediaDevices
    Object.defineProperty(media,'enumerateDevices',{value:async()=>[{deviceId:'qa-camera',kind:'videoinput',label:'QA camera',groupId:'qa'}]})
    Object.defineProperty(media,'getUserMedia',{value:async()=>{
      const image=new Image()
      image.src=qr
      await image.decode()
      const canvas=document.createElement('canvas')
      canvas.width=640
      canvas.height=480
      const ctx=canvas.getContext('2d')
      ctx.imageSmoothingEnabled=false
      const draw=()=>{
        ctx.fillStyle='white'
        ctx.fillRect(0,0,640,480)
        ctx.drawImage(image,170,90,300,300)
      }
      draw()
      setInterval(draw,100)
      return canvas.captureStream(12)
    }})
  },simulatedQr)
  await open(admin,'/admin/scanner','QR scanner')
  await admin.setViewportSize({width:390,height:844})
  await layout(admin)
  await admin.locator('select[name=theatre]').waitFor()
  await responsive(admin)
  assert.ok(await admin.getByRole('button',{name:'Start camera'}).isDisabled())
  assert.ok(await admin.locator('select[name=date]').isDisabled())
  assert.ok(await admin.locator('select[name=show]').isDisabled())
  const schedule=await (await admin.request.get(base+'/api/admin/shows')).json()
  const show=schedule.find(row=>row.status==='scheduled'&&String(row.id)!==bookedShow)
  await admin.locator('select[name=theatre]').selectOption(String(show.theatre_id))
  await admin.locator('select[name=date]').selectOption(new Date(show.starts+19800000).toISOString().slice(0,10))
  await admin.locator('select[name=show]').selectOption(String(show.id))
  await admin.getByText('Enter ticket ID manually',{exact:true}).click()
  await admin.getByLabel('Ticket ID or QR token').fill('invalid-browser-ticket')
  await admin.getByRole('button',{name:'Verify ticket'}).click()
  await admin.getByRole('heading',{name:'Invalid ticket'}).waitFor()
  await capture(admin,'scanner-mobile')
  await admin.setViewportSize({width:768,height:900})
  await admin.getByRole('button',{name:'Start camera'}).click()
  try {
    await admin.getByRole('heading',{name:'Wrong show'}).waitFor({timeout:12000})
  } catch(error) {
    console.log(await admin.locator('#notice, #verification, #reader').evaluateAll(nodes=>nodes.map(node=>({id:node.id,text:node.textContent,box:node.getBoundingClientRect().toJSON(),video:Boolean(node.querySelector('video'))}))))
    await capture(admin,'scanner-camera-debug')
    throw error
  }
  await admin.getByRole('button',{name:'Stop camera'}).click()
  results.push({browserCameraStreamDecoded:true})
  await admin.setViewportSize({width:390,height:844})
  await capture(admin,'scanner-result-mobile')
  await admin.setViewportSize({width:768,height:900})
  await open(admin,'/admin/movies','Movies')
  await layout(admin)
  await admin.locator('table').first().waitFor()
  await capture(admin,'admin-movies-tablet')
  await responsive(admin)
  await admin.setViewportSize({width:320,height:850})
  assert.equal(await admin.locator('td').first().evaluate(node=>getComputedStyle(node).display),'grid')
  await capture(admin,'admin-movies-mobile')
  await admin.setViewportSize({width:1440,height:900})
  assert.equal(await admin.locator('td').first().evaluate(node=>getComputedStyle(node).display),'table-cell')
  await open(admin,'/admin/bookings','Bookings')
  await admin.getByLabel('Show date').waitFor()
  await open(admin,'/admin/check-ins','Check-in history')
  await admin.locator('select[name=result]').waitFor()
  await open(admin,'/admin/shows','Shows')
  await admin.getByRole('link',{name:'Edit',exact:true}).first().click()
  await admin.getByLabel('Regular override (₹)').waitFor()
  const staffPages=[
    ['/admin/theatres','Theatres & screens','a:has-text("Manage screens")'],
    ['/admin/seats?show='+show.id,'Seat management','.room'],
    ['/admin/payments','Payments','table'],
    ['/admin/settings','Settings','#admin-view form']
  ]
  for(const [url,title,ready] of staffPages){
    await open(admin,url,title)
    await admin.locator(ready).first().waitFor()
    await responsive(admin)
  }
  results.push({responsiveWidths:checkedWidths})
  await staff.close()
  assert.deepEqual(failures,[])
  console.log(JSON.stringify({captures,results,uncaughtBrowserErrors:failures},null,2))
}finally{
  console.log('Captured:',captures.join(', '))
  await browser.close()
}
