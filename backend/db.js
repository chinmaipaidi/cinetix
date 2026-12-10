import 'dotenv/config'
import fs from 'node:fs'
import path from 'node:path'
import { randomBytes } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'

const file = process.env.DB_PATH || 'data/cinetix.sqlite'
if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true })
export const db = new DatabaseSync(file)
db.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;')
db.exec(fs.readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'))

export const all = (sql, ...args) => db.prepare(sql).all(...args)
export const get = (sql, ...args) => db.prepare(sql).get(...args)
export const run = (sql, ...args) => db.prepare(sql).run(...args)
export const ref = prefix => prefix + randomBytes(10).toString('hex').toUpperCase()
export const settings = () => Object.fromEntries(all('SELECT * FROM settings').map(row => [row.key,row.value]))
export const transaction = work => {
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = work()
    db.exec('COMMIT')
    return result
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

export class RequestError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}
export function requireValue(condition, message, status = 400) {
  if (!condition) throw new RequestError(status, message)
}

export function expire(now = Date.now()) {
  run("UPDATE booking_seats SET active=0 WHERE booking_id IN (SELECT id FROM bookings WHERE status='pending' AND expires<=?)", now)
  run("UPDATE bookings SET status='expired' WHERE status='pending' AND expires<=?", now)
}

export const schedule = `SELECT sh.*,m.title,m.poster,m.duration,m.genre,
  sc.name AS screen, t.id AS theatre_id,t.name AS theatre,t.address,t.city,t.area,t.pin
  FROM shows sh JOIN movies m ON m.id=sh.movie_id JOIN screens sc ON sc.id=sh.screen_id
  JOIN theatres t ON t.id=sc.theatre_id`
export const publicShows = () => all(schedule + ` WHERE sh.starts>? AND sh.status='scheduled'
  AND m.status!='archived' AND t.archived=0 ORDER BY sh.starts`, Date.now()).map(show => {
  const seats = seatMap(show.id)
  const prices = seats.map(seat => seat.price)
  return { ...show, available: seats.filter(seat => seat.state === 'available').length,
    capacity: seats.length, low: prices.length ? Math.min(...prices) : null, high: prices.length ? Math.max(...prices) : null }
})

export function seatMap(show, user = 0, admin = false) {
  return all(`SELECT ss.*, CASE WHEN b.status='confirmed' THEN 'booked'
    WHEN b.status='pending' AND b.expires>? THEN CASE WHEN b.user_id=? THEN 'selected' ELSE 'locked' END
    WHEN s.maintenance=1 THEN 'maintenance' WHEN ss.blocked=1 THEN 'blocked' ELSE 'available' END AS state,
    CASE WHEN b.user_id=? OR ? THEN b.expires END AS expires,
    CASE WHEN ? THEN b.id END AS booking,
    CASE WHEN ? THEN u.name END AS customer, CASE WHEN ? THEN tk.id END AS ticket,
    CASE WHEN ? THEN tk.checked END AS checked
    FROM show_seats ss JOIN seats s ON s.id=ss.seat_id LEFT JOIN booking_seats bs ON bs.show_seat_id=ss.id AND bs.active=1
    LEFT JOIN bookings b ON b.id=bs.booking_id LEFT JOIN users u ON u.id=b.user_id
    LEFT JOIN tickets tk ON tk.booking_id=b.id AND tk.show_seat_id=ss.id
    WHERE ss.show_id=? ORDER BY ss.y,ss.x`,
  Date.now(),user,user,+admin,+admin,+admin,+admin,+admin,show)
}

export function snapshot(showId, screenId, prices) {
  for (const seat of all('SELECT * FROM seats WHERE screen_id=? AND active=1',screenId)) {
    run(`INSERT INTO show_seats(show_id,seat_id,label,row,x,y,category,price,accessible) VALUES(?,?,?,?,?,?,?,?,?)`,
      showId,seat.id,seat.label,seat.row,seat.x,seat.y,seat.category,prices[seat.category] ?? seat.price,seat.accessible)
  }
}
