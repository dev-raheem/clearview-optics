# ClearView Optics: Website

Website for the ClearView Optics in-hospital optical partnership.
*Your Vision, Our Priority.*

**Live site:** https://clearview-optics.raheemkhan458.workers.dev

The site is a single page: overview, display layouts, products and pricing, value to the hospital, delivery commitment, a revenue calculator, FAQ, and a partnership enquiry form. Enquiries can be viewed on a private admin page.

## Run on your computer

You need Node.js 18 or newer.

```bash
npm install
npm start
```

- Website: http://localhost:4000
- Enquiries: http://localhost:4000/admin (opens only on this computer)

Locally, enquiries are saved in `data/enquiries.json`.

- To use another port: `PORT=4100 npm start`
- To open it on a phone on the same Wi-Fi: `HOST=0.0.0.0 npm start`. The server prints the link to open on the phone.

## Live site on Cloudflare

The live site runs on Cloudflare Workers:
- Cloudflare serves the files in `public/` directly.
- `worker/index.js` handles the enquiry form and the admin page.
- Enquiries are stored in the Cloudflare D1 database `clearview-enquiries`.

```bash
npm run deploy        # applies database migrations, then deploys
```

- **Admin page:** `/admin` on the live site shows a login box. The password is the `ADMIN_PASSWORD` secret. To set or change it, run `npx wrangler secret put ADMIN_PASSWORD`, type the password and press Enter. You can also change it in the Cloudflare dashboard: Workers & Pages → clearview-optics → Settings → Variables and Secrets.
- **Test the Cloudflare version locally:** put `ADMIN_PASSWORD=something` in a `.dev.vars` file, then run `npm run cf:dev`.

## Project layout

```
public/index.html      The website
public/css/style.css   Styles (brand colours are at the top)
public/js/main.js      Animations, revenue calculator, enquiry form
public/admin.html      Enquiries dashboard with CSV export
public/404.html        Page-not-found page
public/assets/         Logo mark, favicon, display illustrations (SVG)
lib/enquiry.js         Form validation, shared by both servers
server.js              Local Node server (JSON file storage)
worker/index.js        Cloudflare Worker (D1 storage, password-checked enquiries API)
migrations/            D1 database schema
wrangler.jsonc         Cloudflare configuration
```

## Common edits

- **Revenue share %:** change `SHARE_MIN` / `SHARE_MAX` at the top of `public/js/main.js`. Every figure on the page updates from these two values.
- **Phone / email:** search for `8736050027` and `clearview2k25@gmail.com` in `public/index.html`.
- **Colours:** the `:root` variables at the top of `public/css/style.css`.
