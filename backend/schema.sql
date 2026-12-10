CREATE TABLE IF NOT EXISTS users (
 id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, hash TEXT NOT NULL,
 role TEXT NOT NULL DEFAULT 'customer' CHECK(role IN ('customer','admin'))
);
CREATE TABLE IF NOT EXISTS sessions (sid TEXT PRIMARY KEY, data TEXT NOT NULL, expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS movies (
 id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, description TEXT NOT NULL,
 genre TEXT NOT NULL, language TEXT NOT NULL, duration INTEGER NOT NULL CHECK(duration > 0),
 certification TEXT NOT NULL, rating REAL NOT NULL CHECK(rating BETWEEN 0 AND 10),
 release_date TEXT NOT NULL, director TEXT NOT NULL, "cast" TEXT NOT NULL, trailer TEXT NOT NULL DEFAULT '',
 poster TEXT NOT NULL DEFAULT '', backdrop TEXT NOT NULL DEFAULT '',
 status TEXT NOT NULL CHECK(status IN ('now','soon','archived'))
);
CREATE TABLE IF NOT EXISTS theatres (
 id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, address TEXT NOT NULL, city TEXT NOT NULL,
 area TEXT NOT NULL, pin TEXT NOT NULL, state TEXT NOT NULL, lat REAL NOT NULL, lon REAL NOT NULL,
 facilities TEXT NOT NULL, contact TEXT NOT NULL DEFAULT '', image TEXT NOT NULL DEFAULT '', archived INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS screens (
 id INTEGER PRIMARY KEY, theatre_id INTEGER NOT NULL REFERENCES theatres(id), name TEXT NOT NULL,
 number INTEGER NOT NULL, UNIQUE(theatre_id,number)
);
CREATE TABLE IF NOT EXISTS seats (
 id INTEGER PRIMARY KEY, screen_id INTEGER NOT NULL REFERENCES screens(id), label TEXT NOT NULL, row TEXT NOT NULL,
 x INTEGER NOT NULL, y INTEGER NOT NULL, category TEXT NOT NULL CHECK(category IN ('Regular','Premium','VIP','Recliner')),
 price INTEGER NOT NULL CHECK(price>=0), accessible INTEGER NOT NULL DEFAULT 0, maintenance INTEGER NOT NULL DEFAULT 0,
 active INTEGER NOT NULL DEFAULT 1, UNIQUE(screen_id,label)
);
CREATE TABLE IF NOT EXISTS shows (
 id INTEGER PRIMARY KEY, movie_id INTEGER NOT NULL REFERENCES movies(id) ON DELETE CASCADE,
 screen_id INTEGER NOT NULL REFERENCES screens(id), starts INTEGER NOT NULL, ends INTEGER NOT NULL,
 language TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'scheduled' CHECK(status IN ('scheduled','cancelled'))
);
CREATE TABLE IF NOT EXISTS show_seats (
 id INTEGER PRIMARY KEY, show_id INTEGER NOT NULL REFERENCES shows(id) ON DELETE CASCADE,
 seat_id INTEGER NOT NULL REFERENCES seats(id), label TEXT NOT NULL, row TEXT NOT NULL, x INTEGER NOT NULL, y INTEGER NOT NULL,
 category TEXT NOT NULL, price INTEGER NOT NULL, accessible INTEGER NOT NULL,
 blocked INTEGER NOT NULL DEFAULT 0, UNIQUE(show_id,seat_id)
);
CREATE TABLE IF NOT EXISTS bookings (
 id TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), show_id INTEGER NOT NULL REFERENCES shows(id),
 status TEXT NOT NULL CHECK(status IN ('pending','confirmed','cancelled','expired')),
 created INTEGER NOT NULL, expires INTEGER NOT NULL, subtotal INTEGER NOT NULL DEFAULT 0, fee INTEGER NOT NULL DEFAULT 0
);
CREATE UNIQUE INDEX IF NOT EXISTS one_pending ON bookings(user_id,show_id) WHERE status='pending';
CREATE TABLE IF NOT EXISTS booking_seats (
 booking_id TEXT NOT NULL REFERENCES bookings(id), show_seat_id INTEGER NOT NULL REFERENCES show_seats(id),
 price INTEGER NOT NULL, active INTEGER NOT NULL DEFAULT 1, PRIMARY KEY(booking_id,show_seat_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS one_claim ON booking_seats(show_seat_id) WHERE active=1;
CREATE TABLE IF NOT EXISTS payments (
 id TEXT PRIMARY KEY, booking_id TEXT NOT NULL REFERENCES bookings(id), request TEXT NOT NULL,
 method TEXT NOT NULL, amount INTEGER NOT NULL, status TEXT NOT NULL, created INTEGER NOT NULL,
 UNIQUE(booking_id,request)
);
CREATE UNIQUE INDEX IF NOT EXISTS one_success ON payments(booking_id) WHERE status='successful';
CREATE TABLE IF NOT EXISTS tickets (
 id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, booking_id TEXT NOT NULL, show_seat_id INTEGER NOT NULL,
 checked INTEGER, void INTEGER NOT NULL DEFAULT 0,
 UNIQUE(booking_id,show_seat_id),
 FOREIGN KEY(booking_id,show_seat_id) REFERENCES booking_seats(booking_id,show_seat_id)
);
CREATE TABLE IF NOT EXISTS checkins (
 id INTEGER PRIMARY KEY, ticket_id TEXT REFERENCES tickets(id), show_id INTEGER NOT NULL REFERENCES shows(id),
 admin_id INTEGER NOT NULL REFERENCES users(id), created INTEGER NOT NULL, result TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS activity (
 id INTEGER PRIMARY KEY, admin_id INTEGER NOT NULL REFERENCES users(id), show_id INTEGER REFERENCES shows(id),
 action TEXT NOT NULL, details TEXT NOT NULL, created INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value INTEGER NOT NULL);
INSERT OR IGNORE INTO settings VALUES ('maxSeats',8),('fee',2500),('cancelMinutes',60),('admissionBefore',45),('admissionAfter',30);
CREATE INDEX IF NOT EXISTS show_schedule ON shows(screen_id,starts,ends);
CREATE INDEX IF NOT EXISTS show_movie ON shows(movie_id,starts);
CREATE INDEX IF NOT EXISTS booking_owner ON bookings(user_id,created);
