import bcrypt from 'bcryptjs'
import { all,get,run,snapshot,transaction } from './db.js'

const titles = [
 ['The Meridian Line','Thriller','English','A cartographer discovers a route through the desert that disappears at sundown.','desert'],
 ['Slow Water','Drama','Malayalam','Two sisters inherit a houseboat and the unresolved mystery of its last passenger.','water'],
 ['Night Signal','Sci-fi','English','A night-shift radio operator hears a broadcast from a city that vanished decades ago.','city'],
 ['Orchard Season','Drama','Hindi','A family returns to the orchard where a lost harvest changed their lives.','forest'],
 ['A House of Echoes','Mystery','Tamil','An archivist follows a series of strange recordings through an abandoned hill station.','mountain'],
 ['The Salt Road','Adventure','Telugu','A courier crosses the coast with a letter that could put an old friend in danger.','coast'],
 ['After the Rain','Romance','Hindi','Two former classmates share a delayed train and a night in the city.','rain'],
 ['North of Here','Adventure','English','A climber follows a missing expedition into the blue light of winter.','winter'],
 ['Paper Moons','Comedy','Kannada','An amateur theatre troupe races to stage its final performance.','orchard'],
 ['Strangers at Dawn','Thriller','Hindi','Three passengers on the first bus out of town are carrying the same photograph.','dawn'],
 ['The Quiet Current','Drama','Telugu','A diver returns to the village that taught her to read the sea.','sea'],
 ['First Light','Sci-fi','Tamil','An observatory technician spots an impossible sunrise on a distant planet.','light']
]
const photo = name => '/art/'+name+'.jpg'
const cities = [
 ['Bhubaneswar','Patia','751024','Odisha',20.352,85.825],['Hyderabad','Jubilee Hills','500033','Telangana',17.432,78.405],
 ['Bengaluru','Indiranagar','560038','Karnataka',12.978,77.64],['Visakhapatnam','Siripuram','530003','Andhra Pradesh',17.718,83.319],
 ['Chennai','Nungambakkam','600034','Tamil Nadu',13.063,80.24],['Mumbai','Bandra','400050','Maharashtra',19.061,72.831]
]
const adminHash = bcrypt.hashSync(process.env.DEMO_ADMIN_PASSWORD || 'AdminCinema2026',12)
const customerHash = bcrypt.hashSync(process.env.DEMO_CUSTOMER_PASSWORD || 'GuestCinema2026',12)
transaction(() => {
  run('INSERT OR IGNORE INTO users(name,email,hash,role) VALUES(?,?,?,?)','Cinema Admin',process.env.DEMO_ADMIN_EMAIL || 'admin@cinetix.test',adminHash,'admin')
  run('INSERT OR IGNORE INTO users(name,email,hash) VALUES(?,?,?)','Demo Guest',process.env.DEMO_CUSTOMER_EMAIL || 'guest@cinetix.test',customerHash)
  if (get('SELECT id FROM movies LIMIT 1')) {
    for (const [title,,,,art] of titles) {
      run("UPDATE movies SET poster=? WHERE title=? AND poster LIKE 'https://images.unsplash.com/photo-%'",photo(art),title)
      run("UPDATE movies SET backdrop=? WHERE title=? AND backdrop LIKE 'https://images.unsplash.com/photo-%'",photo(art),title)
    }
    run("UPDATE theatres SET image=? WHERE address LIKE 'Demo site%' AND image LIKE 'https://images.unsplash.com/photo-%'",photo('theatre'))
    return
  }
  const day = n => new Date(Date.now()+n*86400000).toISOString().slice(0,10)
  const movieIds = titles.map(([title,genre,language,description,image],i) => Number(run(`INSERT INTO movies
    (title,description,genre,language,duration,certification,rating,release_date,director,"cast",poster,backdrop,status)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    title,description,genre,language,105+i*3,'UA',8.8-i*.19,day(i<8?-10+i:15+i),'Demo production','Fictional cast',
    photo(image),photo(image),i<8?'now':'soon').lastInsertRowid))
  for (const [i,[city,area,pin,state,lat,lon]] of cities.entries()) {
    const theatreId = Number(run(`INSERT INTO theatres(name,address,city,area,pin,state,lat,lon,facilities,image)
      VALUES(?,?,?,?,?,?,?,?,?,?)`,i%2?'The Picturehouse':'The Lantern Cinema','Demo site · '+area+', '+city+' '+pin,
      city,area,pin,state,lat,lon,'Step-free access, concessions, accessible seating',photo('theatre')).lastInsertRowid)
    for (let screen=1;screen<=2;screen++) {
      const screenId = Number(run('INSERT INTO screens(theatre_id,name,number) VALUES(?,?,?)',theatreId,'Screen '+screen,screen).lastInsertRowid)
      for (let y=0;y<7+screen;y++) {
        const category = y<3?'Regular':y<6?'Premium':y<8?'VIP':'Recliner'
        const row = String.fromCharCode(65+y)
        for (let x=0;x<10+screen;x++) {
          run('INSERT INTO seats(screen_id,label,row,x,y,category,price,accessible) VALUES(?,?,?,?,?,?,?,?)',
            screenId,row+(x+1),row,x+(x>=5?1:0),y,category,{Regular:18000,Premium:25000,VIP:35000,Recliner:45000}[category],+(y===0&&x===0))
        }
      }
      for (let d=0;d<8;d++) for (const [slot,hour] of [10,14,18,22].entries()) {
        const movie = (slot+(screen-1)*4+d)%8
        const starts = Date.parse(day(d)+'T'+String(hour).padStart(2,'0')+':00:00+05:30')
        if (starts<=Date.now()) continue
        const showId = Number(run('INSERT INTO shows(movie_id,screen_id,starts,ends,language) VALUES(?,?,?,?,?)',
          movieIds[movie],screenId,starts,starts+(125+movie*3)*60000,titles[movie][2]).lastInsertRowid)
        snapshot(showId,screenId,{})
        run('UPDATE show_seats SET blocked=1 WHERE show_id=? AND label=?',showId,'A3')
      }
    }
  }
  const show = get('SELECT id FROM shows ORDER BY starts LIMIT 1')
  const user = get("SELECT id FROM users WHERE role='customer' ORDER BY id LIMIT 1")
  const seat = get("SELECT id,price FROM show_seats WHERE show_id=? AND label='B4'",show.id)
  run("INSERT INTO bookings VALUES('CT-DEMO',?,?,'confirmed',?,?,?,2500)",user.id,show.id,Date.now(),Date.now(),seat.price)
  run("INSERT INTO booking_seats VALUES('CT-DEMO',?,?,1)",seat.id,seat.price)
  run("INSERT INTO payments VALUES('TX-DEMO','CT-DEMO','seed','UPI',?,'successful',?)",seat.price+2500,Date.now())
  run("INSERT INTO tickets(id,token,booking_id,show_seat_id) VALUES('TKT-DEMO',?,'CT-DEMO',?)",crypto.randomUUID(),seat.id)
})
console.log('CINÉTIX seeded.')
