# Memories — Google Drive Photo Album

A premium photo and video gallery (light and dark themes) built with **React + Vite + Tailwind CSS v4 + Framer Motion**. It reads every image and video from one public Google Drive folder and its subfolders through the Google Drive API v3, and shows them in a masonry gallery with albums, a lightbox, slideshow, search and more. Files you add to the folder appear the next time the page is refreshed.

## Features

- Hero with a live photo collage, total photo count and latest upload date
- Masonry gallery (2–5 columns) that keeps each photo's aspect ratio, with skeleton placeholders, infinite scroll and a "Load more" fallback
- Recently added carousel
- **Event albums**: each subfolder of the Drive folder becomes an album with a cover, photo/video counts and date range. Files in deeper subfolders count toward their top-level album. Album links (`…/?album=<id>`) open straight to that album.
- **People**: tag who is in a photo from Google Drive (see below). Each person gets a card in a People section; clicking it shows every photo they're tagged in. Names are searchable, clickable in the viewer's details panel, and shareable as `…/?person=<name>` links and QR codes.
- **Browse by date**: the gallery is sorted by date taken (falling back to upload date), grouped under month headings, with year filter buttons
- **Videos**: shown with a play badge and duration, and played in the viewer with Google Drive's own player (slideshows skip videos)
- **Faster repeat visits**: the photo list is saved in the browser and shown instantly, then refreshed from Drive in the background, with a "N new photos added" notice
- **QR codes** for the whole site, an album or a single photo, with copy and download buttons
- **Install as an app**: web app manifest, icons, an "Install app" button (Chrome, Edge, Android), and a service worker so the site opens offline with the last saved photos
- **Dark mode**: follows the device setting until the visitor picks one, with no white flash on load
- Instant filename search with no extra API calls (press `/` to focus it)
- Newest/oldest sort and a "Surprise me" random photo
- Fullscreen lightbox: arrow keys, `Esc`, swipe on mobile, download and "Open in Drive" links, high-resolution loading with a blurred preview
  - Zoom with the mouse wheel, trackpad pinch, double-click/double-tap, two-finger pinch or the `+` / `−` / `0` keys, and drag to pan
  - Thumbnail strip for jumping between photos
  - Details panel (`I`): file name, date taken, upload date, dimensions, file size and type, camera
- Favorites: heart any photo (in the gallery, or `F` in the viewer). Favorites are saved in the visitor's browser and shown in a Favorites tab, with a counter in the navbar.
- Share links: "Copy link" in the viewer gives a URL like `…/?photo=<id>` that opens the site straight to that photo. On phones it opens the native share sheet.
- Fullscreen slideshow: autoplay that waits for each image to load, Ken Burns effect, `Space` to pause, `F` for fullscreen
- Loading, empty, "no results", "not configured" and error states, with a Retry button and clear explanations of common API errors
- Performance: the gallery uses small thumbnails, full-size images load only in the viewer, rendering is paginated (30 at a time), images use native lazy loading, cards are memoized, and the viewer and slideshow code load on demand

## Project structure

```
├── public/              favicon.svg, placeholder.svg, manifest.webmanifest, sw.js, icons/
├── src/
│   ├── components/      Navbar, Hero, RecentPhotos, Albums, People, Gallery, PhotoCard, FallbackImage,
│   │                    SearchBar, LoadingSkeleton, StatusStates, Lightbox, ZoomableImage,
│   │                    VideoPlayer, ThumbnailStrip, InfoPanel, Slideshow, QrDialog, Toast,
│   │                    About, Footer
│   ├── services/        googleDriveService.js (all Drive API code), libraryCache.js
│   ├── hooks/           useDrivePhotos, useInfiniteScroll, useFavorites, useTheme, useInstallPrompt
│   ├── utils/           imageHelpers.js, albumHelpers.js, peopleHelpers.js, shareHelpers.js
│   ├── App.jsx, main.jsx, index.css
├── .env.example
├── index.html
├── package.json
└── vite.config.js
```

Tailwind CSS v4 is set up through the `@tailwindcss/vite` plugin and the `@theme` block in `src/index.css`, so the project has no `tailwind.config.js` or `postcss.config.js`.

## 1. Google Cloud setup (API key)

1. Open <https://console.cloud.google.com/> and create a project, or pick an existing one.
2. Go to **APIs & Services → Library**, search for **Google Drive API**, and click **Enable**.
3. Go to **APIs & Services → Credentials → Create credentials → API key**.
4. Click the new key to restrict it. The key is part of the browser bundle, so restricting it is important:
   - **Application restrictions → Websites**: add the addresses that will use it, for example
     - `http://localhost:5173/*`
     - `https://your-domain.com/*`
   - **API restrictions → Restrict key**: select **Google Drive API** only.
5. Save, then copy the key.

> You do not need OAuth or a service account. The site only reads a folder that is already public.

## 2. Make the Drive folder public

1. Put the photos in **one** Google Drive folder. Loose photos go straight into the gallery. To make event albums, put each event's photos in its own subfolder (for example `Diwali 2025`); the subfolder name becomes the album name. Videos are supported too.
2. Right-click the folder → **Share** → **General access** → **Anyone with the link** → role **Viewer** → **Done**.
3. Open the folder and copy its ID from the URL:
   `https://drive.google.com/drive/folders/`**`1AbCdEfGhIjKlMnOpQrStUvWxYz`**
4. Photos and subfolders you add to the folder inherit its sharing, so they appear automatically. A file that was shared more strictly on its own may show as "Image unavailable".

## Tagging people in photos

People are tagged by hand in Google Drive, so the tags are always accurate:

1. In Drive, right-click a photo → **File information** → **Details** (or select it and press `Ctrl+Alt+D` / open the ⓘ panel).
2. In the **Description** box, add a line that starts with `People:` and list the names, separated by commas:
   ```
   People: Ravi, Anita Shah
   ```
   `Person:` and `With:` work too, and `&`, `and` or `;` can separate names. Other text in the description is ignored.
3. Refresh the website. The People section appears as soon as one photo is tagged.

Tips:
- Capital letters don't matter (`ravi` and `Ravi` are the same person), but spelling does: `Ravi` and `Ravee` would be two people.
- A group photo can list any number of names; it appears under each person.
- Only people who can edit the Drive folder can change descriptions.
- Tagging people records who appears in which photo. For office or family albums, it's good practice to ask people first.

## 3. Configure environment variables

```bash
cp .env.example .env
```

```env
VITE_GOOGLE_API_KEY=your_restricted_api_key
VITE_DRIVE_FOLDER_ID=your_folder_id
```

Restart the dev server after changing `.env`. Vite reads it only at startup.

## 4. Install and run locally

Requires Node.js 20.19+ or 22.12+.

```bash
npm install
npm run dev
```

Open <http://localhost:5173>.

## 5. Production build

```bash
npm run build     # output goes to dist/
npm run preview   # serves dist/ locally to check the build
```

Environment variables are built into the bundle at build time. Set them on your hosting provider before you build, and add the production domain to the API key's website restrictions.

## 6. Deployment

The output is a static site, so any static host works.

**Vercel**
1. Import the repository at <https://vercel.com/new> (framework preset: Vite).
2. Add `VITE_GOOGLE_API_KEY` and `VITE_DRIVE_FOLDER_ID` under *Settings → Environment Variables*.
3. Deploy, then add `https://your-app.vercel.app/*` to the API key's website restrictions.

**Netlify**
1. New site from Git → build command `npm run build`, publish directory `dist`.
2. Add both variables under *Site configuration → Environment variables*, then redeploy.

**GitHub Pages (included and ready)**

The workflow in `.github/workflows/deploy.yml` builds and deploys the site on every push to `main`. The build uses relative paths, so it works under any repository name.

1. Create an **empty** repository on GitHub. Don't add a README, `.gitignore` or license.
2. Push this project:
   ```bash
   git remote add origin https://github.com/<your-username>/<repo-name>.git
   git push -u origin main
   ```
3. In the repository, open **Settings → Secrets and variables → Actions → New repository secret** and add:
   - `VITE_GOOGLE_API_KEY`
   - `VITE_DRIVE_FOLDER_ID`
4. Open **Settings → Pages** and set **Source** to **GitHub Actions**.
5. Open the **Actions** tab, select **Deploy to GitHub Pages**, and click **Run workflow** (or push any commit).
6. When it finishes, the site is live at `https://<your-username>.github.io/<repo-name>/`.
7. In Google Cloud Console, add `https://<your-username>.github.io/*` to the API key's website restrictions.

The secrets are only used during the build. The API key still ends up in the public JavaScript, as it does on any static host, which is why the key restrictions above matter.

**Any web server (Nginx, Apache, IIS, S3, Firebase Hosting)**: upload the contents of `dist/`. The app uses no client-side routes, so you don't need rewrite rules.

## How images are loaded

| Where | URL used | Why |
|---|---|---|
| Gallery and collage | Drive `thumbnailLink` resized to `=s640` (falls back to `drive.google.com/thumbnail`) | Small, fast, no original downloads |
| Lightbox and slideshow | `lh3.googleusercontent.com/d/<id>=w2400` (with fallbacks) | High resolution, loaded only when opened |
| Download button | `drive.google.com/uc?export=download&id=<id>` | Original file |
| Open in Drive | the file's `webViewLink` | Drive's own viewer |

If every URL for an image fails, the app shows `public/placeholder.svg`.

## Troubleshooting

| Message | Fix |
|---|---|
| "Google Drive is not configured yet" | Create `.env` with both variables and restart `npm run dev`. |
| "The Google API key is invalid" | Check for typos or extra spaces in `VITE_GOOGLE_API_KEY`. |
| "The Google Drive API is not enabled…" | Enable the Drive API in the same Cloud project as the key. |
| "This website's address is not allowed…" | Add the current origin (for example `http://localhost:5173/*`) to the key's website restrictions. |
| "The Drive folder could not be found" | Check the folder ID and that sharing is set to *Anyone with the link*. |
| Gallery is empty | The folder and its subfolders contain no images or videos, or they are shared more strictly than the folder. |
| A video won't play | Drive may still be processing it (new uploads can take a few minutes), or the file is too large for Drive's previewer — use "Open in Google Drive". |
| Old photos still show after deleting them | The saved copy is replaced as soon as the background refresh finishes; refresh once more. |

## Customising

- **Social links**: edit `SOCIAL_LINKS` in `src/components/Footer.jsx`.
- **Colours and fonts**: edit the `@theme` block in `src/index.css`.
- **Batch size and slideshow speed**: `PAGE_SIZE` in `Gallery.jsx`, `SLIDE_DURATION` in `Slideshow.jsx`.
