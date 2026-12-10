# CINÉTIX

CINÉTIX is a cinema ticketing demo with an Express API, SQLite persistence, and an HTML, CSS and vanilla JavaScript interface. The customer site supports movie and theatre discovery, booking, simulated payment and individual admission tickets. The staff console manages the catalog, theatres, screen layouts, show schedules, seat availability, bookings and check-ins.

## Local setup

Install Node.js 22.13 or later. From the CINÉTIX folder, create a local environment file from .env.example and set SESSION_SECRET to a private random value. The local development server can also run without a .env file using built-in development values.

```powershell
npm.cmd ci
npm.cmd run seed
npm.cmd start
```

Use npm in place of npm.cmd on macOS and Linux. Open http://127.0.0.1:3000 for the customer site and http://127.0.0.1:3000/login to sign in as a customer or staff member. Staff accounts open the admin dashboard automatically. Startup creates the schema when necessary. The seed adds 12 fictional movies, six fictional theatres across six Indian cities, two screens per theatre and approximately a week of show dates anchored to seed time.

| Account | Email | Password |
| --- | --- | --- |
| Customer | guest@cinetix.test | GuestCinema2026 |
| Administrator | admin@cinetix.test | AdminCinema2026 |

| Environment variable | Purpose |
| --- | --- |
| PORT | HTTP port. Default 3000. |
| HOST | Bind address. Default 127.0.0.1. |
| SESSION_SECRET | Session signing secret. Production needs at least 32 characters. |
| DB_PATH | Database file. Default data/cinetix.sqlite. |
| DEMO_CUSTOMER_EMAIL and DEMO_CUSTOMER_PASSWORD | Customer seed credentials. |
| DEMO_ADMIN_EMAIL and DEMO_ADMIN_PASSWORD | Admin seed credentials. |

Use demo credentials only for local testing. Change demo credentials before exposing an instance. Production enables secure cookies and requires HTTPS at the application boundary. The supplied start script serves local HTTP.

## Customer workflow

1. Find a movie or theatre. Choose a location using a city, area, PIN code or browser geolocation. Nearby results use straight-line kilometres.
2. Pick a showtime and sign in to reserve seats. Your first selection starts a five-minute hold. Adding or removing seats keeps the original deadline. Checkout displays prices calculated by the server.
3. Choose any simulated payment method. Simulate a failure to retry, a cancellation to release the seats, or a success to receive individual tickets. The payment form uses demo values.
4. Reopen the booking under My Bookings to download a combined PDF, a single PDF, or a QR image. The share button sends a PDF through the device share sheet when available and falls back to downloading it. The booking can be cancelled before the configured cutoff while its tickets are unused.

## Staff workflow

- **Movies** lists the catalog. Choose Add movie or Edit, fill in the details, choose a JPEG, PNG or WebP and save. Selecting another file replaces the poster or backdrop reference. The editor previews the file. A movie with booking, seat-management or check-in history is preserved through archiving. Cancel its upcoming shows first.
- **Theatres & screens** groups screen settings under each theatre. Choose Manage screens on the theatre, then add or edit a screen or open Edit layout. Add a row, add a single seat with a count of one, and leave unused columns for aisles. Select seats for price, category and wheelchair-access changes. Existing shows retain their saved layout and prices.
- **Shows** schedules a movie on a screen. Time inputs use India Standard Time. The server adds a 20-minute cleaning interval and rejects overlaps. Cancelling an upcoming show releases its seats and invalidates and refunds affected tickets in the simulator.
- **Seat management** opens the seat map for a show. Select seats and apply an availability action. Show-level blocks affect that show only. Maintenance applies to the physical seat across shows. Open the booking to cancel a paid seat reservation.
- **QR scanner** requires a theatre, show date and show, in that order. The show option includes the screen and time. Start the camera and grant permission, or expand Enter ticket ID manually. Settings controls the admission window. A second attempt is rejected and recorded. The browser camera requires a secure context such as localhost or HTTPS. A mobile device connecting over a local network needs HTTPS.
- **Payments and Check-in history** show simulator records and staff verification attempts. **Settings** controls the booking limit, booking fee, cancellation cutoff and admission window.

## Resetting demonstration data

Stop the server and use a new DB_PATH, then run the seed and start commands again. To preserve the original database, leave its SQLite, WAL and SHM files together. Uploads are stored separately in uploads and may be archived with the database.

## Tests and screenshots

Run `npm.cmd test` for the API integration tests. They create and remove an isolated test database and use port 31987. Start a seeded server to run `node scripts/browser-check.js`. Set BROWSER_TEST_URL to point at its base URL if needed. Chrome on Windows is detected at the default installation path. Set CHROME_PATH to override it, or use `npx playwright install chromium` where bundled Chromium is required. Browser tests create demo records and save PNG files in screenshots.

The sample artwork uses bundled photography for fictional films and theatres. [Unsplash license](https://unsplash.com/license).
## Deployment

The same Express server serves the site and API. Deploy it as a Node web service. On Render, use the directory containing package.json as the root, npm ci as the build command, and set HOST to 0.0.0.0. Render supplies PORT. Set NODE_ENV to production, a private SESSION_SECRET, and custom demo account credentials. Enable Express trust proxy before session middleware when deploying behind Render's HTTPS proxy so secure cookies work.

For persistent SQLite and poster uploads, attach a Render disk at /var/data, set DB_PATH=/var/data/cinetix.sqlite, and use:

```sh
mkdir -p /var/data/uploads && ln -sfn /var/data/uploads uploads && npm run seed && npm start
```

The Render URL serves the whole app. An optional Vercel project can use an external rewrite from /:path* to https://YOUR-SERVICE.onrender.com/:path*.

[Render Node deployment](https://render.com/docs/deploy-node-express-app) · [Render persistent disks](https://render.com/docs/disks) · [Vercel external rewrites](https://vercel.com/docs/routing/rewrites)
