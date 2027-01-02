# Memories — Google Drive Photo Album

A premium photo and video gallery (light and dark themes) built with **React + Vite + Tailwind CSS v4 + Framer Motion**. It reads every image and video from one public Google Drive folder and its subfolders through the Google Drive API v3, and shows them in a masonry gallery with albums, a lightbox, slideshow, search and more. Files you add to the folder appear the next time the page is refreshed.

## Features

- Hero with a live photo collage, total photo count and latest upload date
- Masonry gallery (2–5 columns) that keeps each photo's aspect ratio, with skeleton placeholders, infinite scroll and a "Load more" fallback
- Recently added carousel
- **Event albums**: each subfolder of the Drive folder becomes an album with a cover, photo/video counts and date range. Files in deeper subfolders count toward their top-level album. Album links (`…/?album=<id>`) open straight to that album.
- **People**: tag who is in a photo from Google Drive (see below). Each person gets a card in a People section; clicking it shows every photo they're tagged in. Names are searchable, clickable in the viewer's details panel, and shareable as `…/?person=<name>` links and QR codes.
- **On this day**: photos taken on today's date in earlier years ("2 years ago"), or from the same week when there are none
- **Places**: a map of every photo with a GPS location (OpenStreetMap). Nearby photos are grouped into one pin; click to zoom in or open them
- **Download as zip**: download everything shown (an album, a person, favorites) or a selection, as one zip of the original files, with a progress card and Cancel. Chrome and Edge save straight to disk, so large albums work too
- **Captions**: any text in a file's Drive description (other than the `People:` line) is shown as the photo's caption, in the viewer and on hover, and is searchable
- **Hide photos**: editors can hide blurry shots or duplicates from the site without deleting them from Drive
- **Editor tools**: **Clean up** finds near-duplicate and blurry photos and hides the extras in one go; **Faces** learns the faces of people you've tagged and suggests them in other photos ("Is this Ravi?"), all on the editor's device; and the viewer's **Photo tools** turn a sideways photo, feature it on the home page, or make it its album's cover
- **Better slideshow**: Ken Burns, fade, slide or zoom transitions, 3–12 seconds per photo, shuffle, background music (MP3s in the Drive folder, or a song from your device), a title card for albums, and a play button on every album
- **Highlight video**: the 🎬 button in the gallery (or **Video** for selected photos) opens a studio that edits a music video automatically. Pick a style (Celebration, Nostalgic, Elegant, Energetic, Travel, Wedding, Minimal), a colour look, a song, a title and a shape (portrait, landscape, square). It finds the song's beat, picks the best photos in date order (skipping near-identical bursts), cuts on the beat with cinematic motion, transitions, grain and titles, previews it live, and exports an MP4 — all in the browser. **Choose, order & caption** lets you pick the photos yourself, drag them into order and type a caption for any of them, and **Include video clips** mixes in short clips from your videos. Tabs in the studio add finer control: **Edit** (pace, video length, photo order, transitions, camera motion, photo fit, and a short/long time on screen for single photos), **Adjust** (brightness, contrast, saturation, warmth, vignette, film grain, beat zoom), **Text** (title style, subtitle, captions and month labels on or off, a retro date stamp, corner text, the ending title and line) and **Music** (where the song starts, and whether cuts follow the beat). Export in 1080p or a smaller 720p
- **Collage maker**: select 2–9 photos and press **Collage**. Choose a layout (grid, polaroid, filmstrip, story), a shape (square, 4:5, 9:16, 3:2), a background, spacing, a colour look and a title, shuffle the arrangement, then download a 2160 px JPEG or share it
- **Year in review**: a card for every year on the home page opens a full-screen story: the year's numbers, a month-by-month chart, the big events, the people and places, the best moments, and a button to turn the year into a highlight video
- **Date scrubber**: a fast-scroll bar on the right of the gallery. Drag it to see the month, let go to jump there (arrow keys, Home and End work too)
- **Smart search** (optional): press **Search inside photos** under the gallery toolbar and search finds photos by what's in them ("beach", "cake", "group photo", "sunset"), not only by name, caption or person. It runs on the visitor's device with an image-recognition model (CLIP, about 150 MB, downloaded once from a CDN and cached by the browser). The first run looks at every photo once, and the results are saved in the browser, so later visits only look at new photos
- **Live event wall**: **More → Live event wall** turns a TV or projector into a full-screen wall for a party: Spotlight, Mosaic or Polaroid layouts, a clock, and new photos appear with "A new photo just arrived" as guests upload them (it checks Drive every minute by default, every 30 seconds to 5 minutes in its settings, or press **Check now**). When guest uploads are on it shows a QR code so guests can add their photos
- **Photo book (PDF)**: **More → Photo book** in the gallery (or on selected photos in Select mode) lays the photos out into pages with a cover, month headings and captions, in A4, A4 landscape or square on white, cream or black paper, then downloads a print-ready PDF made on your device
- **Greeting cards**: choose **Make a card** in the viewer's details panel, or select photos and choose **More → Greeting card** (then pick which photo to use). Ten designs (birthday, anniversary, wedding, Diwali, Holi, Eid, Christmas, New Year, thank you and plain), editable text, square, portrait or story shape, downloaded as a JPEG or shared
- **Then & now**: select two photos and choose **More → Then & now** to compare them with a slider, side by side or stacked ("4 years apart"), and download the result
- **Trip replay**: **Replay the journey** in Places (and **More → Trip replay** in the gallery) flies along the route between the places photos were taken, in date order, showing the photos at each stop, with play/pause, previous/next stop and 0.5×–2× speed
- **Games**: **More → Who’s in this photo? quiz** shows a photo zoomed in and blurred, slowly revealing it, and asks who’s in it (built from your people tags, with scores, a personal best and a shareable score card). **More → Photo puzzle** turns a photo into a sliding or swap puzzle (3×3 to 5×5) with a timer, best times and an "I solved it" card
- **Person stories**: on a person's page, **<Name>’s story** plays their photos through the years as a full-screen story: the first photo, a chapter per year, who they're often seen with, their favourite events and the latest photo
- **Photo calendar**: **More → Photo calendar** makes a 12-month calendar PDF with the best photo for each month (swap any of them), marking birthdays and work anniversaries
- **Poster**: **More → Poster** packs up to 200 photos into one big print (grid, mosaic, heart or big-centre layouts, A3 to A1), downloaded as a JPEG or PDF
- **Birthdays and work anniversaries**: the home page wishes "Happy birthday, Anita!" on the day, with her photos and buttons to make a card or watch her story, and lists what's coming up this week. See [Birthdays and work anniversaries](#birthdays-and-work-anniversaries)
- **Languages**: English, हिन्दी and ગુજરાતી, from the language button in the top bar (remembered on each device)
- **Keyboard shortcuts**: press `?` (or **Keyboard shortcuts** in the footer) to see them all; `/` jumps to search
- **Guest uploads** (optional): a **Were you there? Add your photos** card lets visitors upload into a "Guest uploads" folder with Google's own uploader. See [Guest uploads](#guest-uploads-optional)
- **Animations**: photos grow out of their card into the viewer and shrink back on close, cards glide to their new place when you search, filter or sort, they fade in as you scroll, the hero collage drifts as you scroll, album covers flip through photos on hover, and hearts burst when you favorite. All of it turns off with the device's "reduce motion" setting
- **Edit tags on the website** (optional): people who can edit the Drive folder sign in with Google and can add or remove names in the viewer, rename or remove a person everywhere, and tag many photos at once with Select mode. Changes are saved to Drive and show up straight away.
- **Photo editor** (editors): **Edit photo** in the viewer's details panel crops (free, square, 4:5, 16:9 and more), straightens and turns a photo, adjusts light and colour, and adds filters. Download the result, or **Save a copy to Drive** next to the original, with the option to hide the original from the site. The original file is never changed
- **Captions and dates for many photos** (editors): in Select mode, **More → Caption…** replaces, adds to or removes the caption on every selected photo, and **More → Date…** sets a date, shifts dates by days and hours (for a camera set to the wrong time), or goes back to the camera's date. **Change date** in the viewer's Photo tools fixes one photo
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
│   │                    About, Footer, PeopleEditor, PromptDialog, EditorBar, SelectionBar,
│   │                    OnThisDay, Places, MapView, PhotoFlight, DownloadPanel, CaptionEditor, HeartBurst,
│   │                    HighlightMaker, StudioControls, PhotoChooser, CollageMaker, YearsStrip, YearInReview,
│   │                    DateScrubber, CleanUp, FaceSuggestions, GuestUploadCta, MoreMenu, SmartSearchToggle,
│   │                    BulkEditDialog, PhotoBook, GreetingCard, ThenAndNow, EventWall, PhotoEditor, TripReplay,
│   │                    PeopleQuiz, PhotoPuzzle, PersonStory, PhotoCalendar, PhotoPoster, CelebrationBanner,
│   │                    PeopleDatesDialog, ShortcutsHelp
│   ├── services/        googleDriveService.js (reading Drive), libraryCache.js, peopleDatesService.js,
│   │                    driveAuth.js (Google sign-in), driveTagService.js (saving tags)
│   ├── hooks/           useDrivePhotos, useInfiniteScroll, useFavorites, useTheme, useInstallPrompt,
│   │                    useDriveAuth, useSmartSearch
│   ├── utils/           imageHelpers.js, albumHelpers.js, peopleHelpers.js, descriptionHelpers.js,
│   │                    shareHelpers.js, async.js, memoriesHelpers.js, flightHelpers.js, scrollLock.js,
│   │                    zipDownload.js, zipPicker.js, tripStops.js, peopleDates.js (birthdays and anniversaries)
│   ├── collage/         drawCollage.js (collage layouts)
│   ├── cleanup/         imageAnalysis.js (duplicate fingerprints and sharpness)
│   ├── faces/           faceEngine.js (face finding and matching), faceCache.js (scan results in IndexedDB)
│   ├── uploads/         guestUpload.js (Google Picker upload), saveCopy.js (save an edited copy to Drive)
│   ├── search/          smartSearch.js (search by what is in a photo, CLIP in the browser)
│   ├── book/            bookLayout.js (photo book pages), pdfWriter.js (PDF file)
│   ├── cards/           drawCard.js (greeting card designs)
│   ├── editing/         photoEdits.js (crop, adjust and filters)
│   ├── games/           quiz and puzzle logic
│   ├── print/           calendar and poster layouts
│   ├── i18n/            languages (English, Hindi, Gujarati)
│   ├── video/           styles.js (styles, looks, shapes), editOptions.js (studio edit options), beats.js (beat
│   │                    detection), timeline.js (the edit), imageStore.js, renderer.js (drawing frames),
│   │                    encoder.js (MP4 export)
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
- You can also edit tags from the website itself. See the next section.
- Tagging people records who appears in which photo. For office or family albums, it's good practice to ask people first.

### Captions, hidden photos and photo settings

The same Description box holds a caption and a few settings:

```
Cutting the cake together
People: Ravi, Anita Shah
Hidden: yes
Rotate: 90
Featured: yes
Album cover: yes
Date: 2024-12-25 18:30
```

- Any other text becomes the caption. It shows in the viewer and on hover, and search finds it. **Note:** text that was already in your descriptions now appears as captions too.
- `Hidden: yes` keeps a photo off the website. Editors who are signed in see a **Hidden** tab in the gallery to bring photos back. The folder is still public, so anyone who opens it in Google Drive can still see hidden files. Hiding only tidies up the website.
- `Rotate: 90` (or 180, 270) turns the photo clockwise on the website, everywhere it appears. The file in Drive is not changed.
- `Featured: yes` puts the photo first in the home page collage.
- `Album cover: yes` makes it the cover of its album (one per album).
- `Date: 2024-12-25` (optionally with a time, `18:30`) overrides the date the photo was taken, for sorting, month headings, On this day and everything else. Use it for scanned prints or a camera with the wrong clock. The details panel shows "Set on the website" for these dates.

Editors normally set these with the buttons in the viewer, but typing them in Drive works too.

### Birthdays and work anniversaries

Editors open a person's page and press **Birthday & anniversary**. The dates are saved as lines in the **description of the main Drive folder** (right-click the folder → File information → Details), which you can also type by hand:

```
Birthday: Anita Shah, 14 March
Birthday: Ravi, 2 October 1990
Work anniversary: Ravi, 1 June 2019
```

- The name must match the person's tag. The birthday year is optional and is never shown; the work anniversary year counts the years ("Ravi’s 5th work anniversary").
- Dates can also be written `1990-10-02`, `02/10/1990` (day first) or `October 2`.
- Anyone who can open the folder can read its description, so only add dates people are happy to share.

### Slideshow and video music

Put MP3 (or other audio) files in the Drive folder. They don't appear in the gallery; instead they are offered under **Music** in the slideshow settings (the ♫ / ⚙ button). Visitors can also pick a song from their own device. The same songs are offered in the highlight video studio, where the cuts follow the song's beat.

### Highlight videos

Videos are made on the visitor's device: nothing is uploaded. Chrome, Edge and Safari 16.4+ export an MP4 in a few seconds with WebCodecs; other browsers record it in real time (MP4 or WebM), so keep the tab visible until it finishes. A video is as long as the song (up to 3 minutes, or 15 s – 90 s when you choose a length in the **Edit** tab) and uses up to 120 photos; with more photos, the best spread across the dates is chosen. Favorites are preferred, and the best photo becomes the title backdrop.

## Editing tags from the website (optional)

With a Google OAuth Client ID configured, a small **Editor sign in** link appears in the footer. Visitors who aren't signed in see no editing controls.

Once signed in:
- **In the viewer**: open the details panel (`I`). Click **×** on a name to remove it, or type a name and press **Add**. Separate several names with commas.
- **Captions**: in the viewer's details panel, **Add a caption** / **Edit caption** (Ctrl+Enter saves).
- **Hide**: **Hide from the site** in the details panel, or select photos and press **Hide**. Hidden photos are listed in the gallery's **Hidden** tab, where **Show on the site** or **Unhide** brings them back.
- **On a person's page**: **Rename** fixes a spelling in every photo, and renaming to an existing person merges the two. **Remove tag** takes the name off every photo. The photos themselves are never deleted.
- **Select mode**: click **Select** above the gallery, pick photos (or **Select all**), then **Add people**, **Remove people**, **Feature** or **Hide**. Press `Esc` to leave.
- **Photo tools** (details panel): **Left** / **Right** turn a sideways photo, **Feature on home** puts it in the home page collage, **Make album cover** sets its album's cover, and **Change date** fixes when it was taken.
- **Captions and dates for many photos**: in Select mode, **More → Caption…** or **More → Date…** (set, shift by days and hours, or back to the camera's date). A preview shows the change before it is saved.
- **Edit photo** (details panel): crop, turn, adjust and add a filter, then **Save a copy to Drive**. The copy goes into the same folder as the original. The first time, Google asks you to confirm that folder in its picker. This uses the same limited permission as guest uploads (the site can only touch files it created), so the original is never changed. Tick **Hide the original from the site** to show only the edited copy.
- **Clean up** (editor bar): compares every photo on your device and groups near-duplicates, marking the best of each group (favourited, tagged, sharpest, largest). It also lists blurry photos at three levels. Tap photos to choose, then **Hide from the site**.
- **Faces** (editor bar): learns each person's face from photos you've already tagged (one person per photo works best), then scans untagged photos, or all of them, and asks "Is this …?". Confirm one at a time or **Yes to all**. It runs entirely in the browser with about 12 MB of face-recognition models (`public/models/face`, from [@vladmandic/face-api](https://github.com/vladmandic/face-api), MIT). The first scan takes a while; results are remembered on that device, so later scans only look at new photos.

Every change is written to the photo's description in Drive, so it is the same as editing it by hand. Only the line being changed is touched, and other text in the description is kept. Changes appear on the site straight away.

**Who can edit?** Google Drive decides. A signed-in person who only has view access to the folder gets "You don't have permission to edit this photo". The sign-in only grants access to file details (names, descriptions), not file contents. The token is kept in memory, so signing in again is needed after about an hour or a page reload.

### One-time setup

1. In [Google Cloud Console](https://console.cloud.google.com/), open the same project as your API key.
2. **APIs & Services → OAuth consent screen**: choose **External**, fill in the app name and your email, and leave it in **Testing** mode. Under **Test users**, add the Google account of everyone who should be able to edit (up to 100).
3. **APIs & Services → Credentials → Create credentials → OAuth client ID**:
   - Application type: **Web application**
   - **Authorized JavaScript origins**: `http://localhost:5173` and `https://<your-username>.github.io` (origins only, no path)
4. Copy the **Client ID** (it ends in `.apps.googleusercontent.com`) into `.env` as `VITE_GOOGLE_CLIENT_ID` and restart `npm run dev`.
5. For GitHub Pages, add it as a repository secret named `VITE_GOOGLE_CLIENT_ID` too, then re-run the workflow.

While the app is in Testing mode, Google shows a "Google hasn't verified this app" screen at sign-in. Click **Continue**. That is expected for a private tool and needs no review by Google.

## Guest uploads (optional)

Let people add their own photos from an event:

1. In the shared Drive folder, create a subfolder named **Guest uploads** (or **Uploads** / **Guest photos**). After the next refresh, the site shows a **Were you there? Add your photos** card.
2. Give uploaders edit access to *that subfolder only*: share it with their Google accounts as **Editor**. (Sharing it as "Anyone with the link: Editor" also works, but then anyone with the link could delete files in it.)
3. In Google Cloud Console, enable the **Google Picker API** for the project. If your API key has API restrictions, allow the Picker API on it too.
4. Uploaders sign in with Google and allow "see and edit only the files you use with this app" (`drive.file`). The site never sees their other files.

Uploads need the OAuth Client ID from the editor setup. While the consent screen is in **Testing** mode, only the test users you added can sign in. To let anyone upload, publish the consent screen to **Production**. `drive.file` needs no review by Google, but editor sign-in (`drive.metadata`) will then show a "Google hasn't verified this app" warning unless the app is verified.

Uploaded photos appear on the site a few seconds after the upload, once Drive has made their thumbnails, as a **Guest uploads** album. Editors can hide any of them.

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
   - `VITE_GOOGLE_CLIENT_ID` (optional, only for editing tags)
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
| "Sign-in isn't set up" / no Editor sign in link | Add `VITE_GOOGLE_CLIENT_ID` and rebuild. |
| Sign-in popup says "Access blocked" or "redirect_uri_mismatch" | Add the site's origin to the OAuth client's Authorized JavaScript origins, and add the account as a test user. |
| "You don't have permission to edit this photo" | Share the Drive folder with that Google account as an Editor. |
| The map is missing | Only photos with GPS data get a pin. Phones usually record it; cameras and screenshots often don't, and some apps remove it when sharing. |
| Zip download fails or is very slow | The original files come straight from Drive. On browsers other than Chrome/Edge the whole zip is built in memory, so download big albums in parts there. |
| Slideshow music doesn't play | Check that the audio file is in the shared folder and that the browser tab isn't muted. |
| The "Add your photos" card doesn't appear | The subfolder must be directly inside the main folder and named *Guest uploads*, *Uploads* or *Guest photos*, and `VITE_GOOGLE_CLIENT_ID` must be set. Refresh once after creating it. |
| Uploading says "The API developer key is invalid" or the uploader doesn't open | Enable the Google Picker API, and allow it on the API key if the key has API restrictions. |
| Face suggestions finds nothing | Tag a few photos where one person is clearly visible and facing the camera. Tiny or side-on faces are skipped. |
| Highlight video export fails or is slow | Use a recent Chrome or Edge for fast MP4 export. If the photos can't be downloaded, check that the files are shared as *Anyone with the link*. |
| Old photos still show after deleting them | The saved copy is replaced as soon as the background refresh finishes; refresh once more. |

## Customising

- **Social links**: edit `SOCIAL_LINKS` in `src/components/Footer.jsx`.
- **Colours and fonts**: edit the `@theme` block in `src/index.css`.
- **Batch size and slideshow speed**: `PAGE_SIZE` in `Gallery.jsx`, `SLIDE_DURATION` in `Slideshow.jsx`.
