# ARKYNE registration website

A responsive, multi-step registration website with a Google Sheets backend. The frontend is plain HTML/CSS/JavaScript, so it can be hosted on GitHub Pages, Netlify, or any static web host.

## Included

- `index.html` — page structure and registration steps
- `styles.css` — responsive dark ARKYNE visual system
- `script.js` — validation, review and submission
- `Code.gs` — Google Apps Script endpoint that appends registrations to Sheets

## 1. Connect the Google Form and response sheet

`Code.gs` is configured for the ARKYNE Google Form, spreadsheet, and Google Drive folder (`ARKYNE Payment Screenshots`). The form currently asks for email, name, college, gender, and year of study. Running `setupForm()` ensures the required **phone number**, **department**, **Transaction ID**, and **Payment Screenshot Link** questions exist in the form and creates/checks the Drive folder.

The website collects payment proof on Step 3 (after the confirmation step):
- Place your UPI QR code image in this folder as **`upi-qr.png`**.
- Participants must enter a **Transaction ID / UTR** and upload a **payment screenshot** (PNG, JPG, WEBP, GIF, or HEIC, max 5 MB).
- On submit, `Code.gs` uploads the screenshot to Google Drive under the deploying account (`adilkrishna808@gmail.com`) and submits the Drive file link + Transaction ID to the Google Form, which writes them to the linked spreadsheet.

The form currently requires respondents to sign in. The website submits responses through Apps Script using the email entered on the page, so participants do not submit directly through the Google Forms page.

## 2. Set up and deploy the backend

1. Sign in to Google as **`adilkrishna808@gmail.com`** (so `DriveApp` saves screenshots into that Drive account) and open [Google Apps Script](https://script.google.com/).
2. Replace the starter code with this folder's `Code.gs`, then save.
3. Select `setupForm` in the function menu and click **Run**. Authorize **both** Form/Sheets and **Google Drive** permissions when prompted.
4. Confirm the execution log shows the form questions, spreadsheet, and Drive folder URL are ready (no account warning).
5. Choose **Deploy → Manage deployments → Edit → New version** (or **New deployment → Web app**). Set **Execute as** to **Me** (`adilkrishna808@gmail.com`) and **Who has access** to **Anyone**, then deploy.
6. Copy the Web App URL ending in `/exec`.

If you want screenshots stored inside a specific existing Drive folder, paste that folder's ID into `DRIVE_FOLDER_ID` in `Code.gs`. Uploaded screenshots stay private to `adilkrishna808@gmail.com` by default — if other organizers need to open screenshot links from the Sheet, share the `ARKYNE Payment Screenshots` folder with them as Viewer in Google Drive.

If `setupForm()` reports that the form is linked to a different spreadsheet, update `SPREADSHEET_ID` in `Code.gs` to the desired destination before running it again. The endpoint is public, so anyone who can access the registration page can submit a response; add abuse protection before a high-volume launch.

## 3. Connect the frontend

Open `script.js` and replace:

```js
const GOOGLE_SCRIPT_URL = "PASTE_YOUR_GOOGLE_APPS_SCRIPT_WEB_APP_URL_HERE";
```

with your deployed `/exec` URL. Save the file. The site cannot submit registrations until this URL is set.

## 4. Preview and publish

- For a quick local preview, open `index.html` in a browser. The form will validate and show the review screen, but it will not claim a registration was saved until the backend URL is configured.
- Publish the folder to GitHub Pages or Netlify. Keep `index.html`, `styles.css`, and `script.js` together in the same directory.
- Test one registration using your own details, confirm it appears in the Sheet, then delete the test row if needed.

## 5. Customize before announcing

Update the event year, venue, dates, contact details and privacy wording as appropriate. The event listings on the page are illustrative placeholders, not confirmed event listings.

## Notes

- Uploaded screenshots are stored privately in `adilkrishna808@gmail.com`'s Google Drive folder (`ARKYNE Payment Screenshots`), and their Drive links are saved in the linked spreadsheet.
- Each successful registration is submitted as a Google Forms response and appears in the form's linked spreadsheet.
- The success screen appears only after the endpoint uploads the screenshot, submits the form, and returns a successful JSON response.
- This starter does not automatically verify bank settlements or enforce per-event capacity.
