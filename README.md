# Homestay Manager (PWA)

A free, offline-capable booking app for homestay owners. No server, no account, no fees.

## What it does
- **Home**: tonight's status of every unit, check-ins/outs today, occupancy, money received and outstanding
- **Calendar**: month view and a per-unit timeline; tap a day or an empty timeline cell to add a booking
- **Bookings**: add / edit / delete, search, filter; warns about double bookings; one-tap WhatsApp to the guest
- **Payments**: record deposits and balances per booking; see what is outstanding and every payment received
- **Units**: your rooms/houses with rate, capacity, colour and notes; occupancy per unit
- **Settings**: business name, currency, country code, week start, backup / restore, CSV export

## Put it online for free (needed once, so your phone can install it)
A PWA must be served over **https**. Any of these free hosts will do. Upload the whole folder (the files in this zip):

1. **Cloudflare Pages** – create a project, choose *Direct Upload*, upload this folder or zip.
2. **Netlify** – use *Netlify Drop* and drag the folder in.
3. **GitHub Pages** – create a public repository, upload the files, then enable Pages in the repository settings.

Free-tier terms can change, so check each site's pricing page. This app is only a few small static files.

## Install on your phone
- **Android (Chrome)**: open your site, then menu (⋮) → *Install app* (or *Add to Home screen*).
- **iPhone / iPad (Safari)**: open your site, tap **Share** → *Add to Home Screen*.

After the first visit it also works offline.

## Your data
- Stored **only on the device and browser you use**. It is not synced between your phone and a laptop.
- **Back up regularly**: Settings → *Download backup*. Use *Restore backup* to move to a new phone or recover data.
- Clearing browser data or uninstalling the app erases the data unless you have a backup.

## Try it on your computer
```
cd homestay-app
python3 -m http.server 8000
```
Then open http://localhost:8000 (localhost counts as secure, so install and offline work there too).

## Files
`index.html`, `styles.css`, `app.js` – the app · `manifest.webmanifest` – install info · `sw.js` – offline support · `icons/` – app icons
