const SPREADSHEET_ID = '1KJmgnd1ixCIHX0DpysA8QjfGmFc74dRdtrS42YweQgs';
const SHEET_ID = 1790697509;
const DRIVE_OWNER_EMAIL = 'adilkrishna808@gmail.com';
const DRIVE_FOLDER_NAME = 'ARKYNE Payment Screenshots';
// Optional: paste an existing Google Drive folder ID to store screenshots there instead of auto-creating by name.
const DRIVE_FOLDER_ID = '';
const YEAR_CHOICES = ['1 yr', '2 yr', '3 yr', '4 yr'];
const DEPARTMENT_CHOICES = ['CSE', 'ECE', 'EEE', 'ME', 'Civil', 'CSE AI', 'CSE Cyber Security'];
const MAX_SCREENSHOT_BYTES = 5 * 1024 * 1024; // 5 MB
const IMAGE_MIME_PATTERN = /^image\/[a-z0-9.+-]+$/i;
const IMAGE_EXTENSIONS = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/pjpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/heic': 'heic',
  'image/heif': 'heif',
  'image/avif': 'avif',
  'image/bmp': 'bmp',
  'image/x-ms-bmp': 'bmp',
  'image/tiff': 'tiff',
  'image/x-icon': 'ico',
  'image/vnd.microsoft.icon': 'ico',
  'image/svg+xml': 'svg',
  'image/apng': 'apng',
  'image/x-adobe-dng': 'dng'
};
const EXPECTED_HEADERS = [
  'Timestamp',
  'Name',
  'college currently studying',
  'Gender',
  'year of studying',
  'Email Address',
  'phone number',
  'department',
  'Transaction ID',
  'Payment Screenshot Link'
];

function setupForm() {
  const sheet = getResponseSheet();
  ensureSheetHeaders(sheet, EXPECTED_HEADERS);
  const folder = getPaymentFolder();
  const effectiveEmail = Session.getEffectiveUser().getEmail();
  const accountWarning = effectiveEmail && effectiveEmail.toLowerCase() !== DRIVE_OWNER_EMAIL.toLowerCase()
    ? ` WARNING: Current account is ${effectiveEmail}, not ${DRIVE_OWNER_EMAIL}. Deploy from ${DRIVE_OWNER_EMAIL} to save screenshots into that Drive.`
    : '';
  return `Response sheet headers and Drive folder are ready (${folder.getUrl()}).${accountWarning}`;
}

function doPost(e) {
  let uploadedFile = null;
  try {
    const data = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const required = ['fullName', 'email', 'phone', 'college', 'department', 'gender', 'year', 'transactionId'];
    required.forEach(key => {
      if (!String(data[key] || '').trim()) throw new Error(`Missing required field: ${key}`);
    });
    if (data.consent !== true) throw new Error('Consent is required.');

    if (!isValidEmail(data.email)) throw new Error('Enter a valid email address.');
    const phoneDigits = String(data.phone).replace(/\D/g, '');
    if (phoneDigits.length < 10 || phoneDigits.length > 13) throw new Error('Enter a valid phone number.');
    if (!YEAR_CHOICES.includes(data.year)) throw new Error('Select a valid year of study.');
    if (!DEPARTMENT_CHOICES.includes(data.department)) throw new Error('Select a valid department.');
    if (!['male', 'Female', 'Other'].includes(data.gender)) throw new Error('Select a valid gender.');
    if (data.gender === 'Other' && !String(data.genderOther || '').trim()) {
      throw new Error('Please specify your gender.');
    }

    const transactionId = String(data.transactionId).trim();
    if (!isValidTransactionId(transactionId)) {
      throw new Error('Enter a valid Transaction ID / UTR (6–64 characters).');
    }

    const screenshot = validateScreenshotPayload(data.paymentScreenshot);
    const bytes = Utilities.base64Decode(screenshot.base64);
    if (!bytes.length) throw new Error('Payment screenshot file is empty.');
    if (bytes.length > MAX_SCREENSHOT_BYTES) throw new Error('Payment screenshot must be 5 MB or smaller.');

    const genderResponse = data.gender === 'Other'
      ? `Other: ${String(data.genderOther).trim()}`
      : data.gender;

    const timestamp = Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'Asia/Kolkata', 'yyyyMMdd_HHmmss');
    const fileName = `${safeFilePart(data.fullName)}_${safeFilePart(transactionId)}_${timestamp}.${screenshot.extension}`;
    const blob = Utilities.newBlob(bytes, screenshot.mimeType, fileName);

    const folder = getPaymentFolder();
    uploadedFile = folder.createFile(blob);
    uploadedFile.setDescription(`ARKYNE payment proof | Name: ${String(data.fullName).trim()} | Email: ${String(data.email).trim()} | Transaction ID: ${transactionId}`);
    const screenshotUrl = uploadedFile.getUrl();

    const lock = LockService.getScriptLock();
    lock.waitLock(10000);
    try {
      const sheet = getResponseSheet();
      const headerIndexes = ensureSheetHeaders(sheet, EXPECTED_HEADERS);
      const rowLength = Math.max(...Object.values(headerIndexes)) + 1;
      const row = new Array(rowLength).fill('');
      row[headerIndexes['timestamp']] = new Date();
      row[headerIndexes['name']] = safeCell(data.fullName);
      row[headerIndexes['college currently studying']] = safeCell(data.college);
      row[headerIndexes['gender']] = safeCell(genderResponse);
      row[headerIndexes['year of studying']] = safeCell(data.year);
      row[headerIndexes['email address']] = safeCell(data.email);
      row[headerIndexes['phone number']] = safeCell(data.phone);
      row[headerIndexes['department']] = safeCell(data.department);
      row[headerIndexes['transaction id']] = safeCell(transactionId);
      row[headerIndexes['payment screenshot link']] = screenshotUrl;
      sheet.appendRow(row);
    } finally {
      lock.releaseLock();
    }

    return jsonResponse({ success: true });
  } catch (error) {
    if (uploadedFile) {
      try {
        uploadedFile.setTrashed(true);
      } catch (cleanupError) {
        // Ignore cleanup failure so the original error is returned.
      }
    }
    return jsonResponse({ success: false, message: error.message || 'Unknown server error.' });
  }
}

function getResponseSheet() {
  const spreadsheet = SpreadsheetApp.openById(SPREADSHEET_ID);
  const sheet = spreadsheet.getSheets().find(item => item.getSheetId() === SHEET_ID);
  if (!sheet) throw new Error('The configured response sheet tab was not found.');
  return sheet;
}

function ensureSheetHeaders(sheet, expectedHeaders) {
  const lastCol = sheet.getLastColumn();
  const headers = lastCol > 0
    ? sheet.getRange(1, 1, 1, lastCol).getDisplayValues()[0]
    : [];
  const indexMap = {};
  headers.forEach((header, index) => {
    const key = String(header || '').trim().toLowerCase();
    // Always use the first matching column so duplicate trailing columns are ignored.
    if (key && indexMap[key] === undefined) {
      indexMap[key] = index;
    }
  });
  let nextCol = headers.length;
  expectedHeaders.forEach(header => {
    const key = header.toLowerCase();
    if (indexMap[key] === undefined) {
      sheet.getRange(1, nextCol + 1).setValue(header);
      indexMap[key] = nextCol;
      nextCol += 1;
    }
  });
  return indexMap;
}

function getPaymentFolder() {
  if (DRIVE_FOLDER_ID) {
    return DriveApp.getFolderById(DRIVE_FOLDER_ID);
  }
  const folders = DriveApp.getFoldersByName(DRIVE_FOLDER_NAME);
  if (folders.hasNext()) {
    return folders.next();
  }
  return DriveApp.createFolder(DRIVE_FOLDER_NAME);
}

function validateScreenshotPayload(screenshot) {
  if (!screenshot || typeof screenshot !== 'object') {
    throw new Error('Payment screenshot is required.');
  }
  const mimeType = String(screenshot.mimeType || '').trim().toLowerCase();
  if (!IMAGE_MIME_PATTERN.test(mimeType)) {
    throw new Error('Only image files are allowed (all image formats supported). Videos, PDFs, audio, and other media are not permitted.');
  }
  const extension = getImageExtension(mimeType, screenshot.fileName);
  if (typeof screenshot.base64 !== 'string' || !screenshot.base64.trim()) {
    throw new Error('Payment screenshot data is missing.');
  }
  const base64 = screenshot.base64.trim();
  if (base64.length > Math.ceil((MAX_SCREENSHOT_BYTES * 4) / 3) + 1024) {
    throw new Error('Payment screenshot must be 5 MB or smaller.');
  }
  return { mimeType, extension, base64 };
}

function getImageExtension(mimeType, fileName) {
  if (IMAGE_EXTENSIONS[mimeType]) return IMAGE_EXTENSIONS[mimeType];
  const nameMatch = String(fileName || '').toLowerCase().match(/\.([a-z0-9]{2,5})$/);
  if (nameMatch) return nameMatch[1];
  const subType = mimeType.split('/')[1] || 'img';
  return subType.replace(/^x-/, '').replace(/[^a-z0-9]/g, '').slice(0, 6) || 'img';
}

// Prevent user-entered values beginning with =, +, - or @ from being treated as formulas.
function safeCell(value) {
  const text = String(value == null ? '' : value).trim();
  return /^[=+\-@]/.test(text) ? `'${text}` : text;
}

function safeFilePart(value) {
  const cleaned = String(value || '')
    .trim()
    .replace(/[^A-Za-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
  return cleaned || 'entry';
}

function isValidEmail(value) {
  const email = String(value || '').trim();
  if (!email || email.length > 254) return false;
  const parts = email.split('@');
  if (parts.length !== 2) return false;
  const [local, domain] = parts;
  if (!local || local.length > 64 || !domain || domain.length > 253) return false;
  if (local.startsWith('.') || local.endsWith('.') || local.includes('..')) return false;
  if (!/^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+$/.test(local)) return false;
  const labels = domain.split('.');
  if (labels.length < 2) return false;
  const tld = labels[labels.length - 1];
  if (!/^[A-Za-z]{2,}$/.test(tld)) return false;
  return labels.every(label =>
    /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/.test(label)
  );
}

function isValidTransactionId(value) {
  return /^[A-Za-z0-9._/\- ]{6,64}$/.test(String(value || '').trim());
}

function jsonResponse(payload) {
  return ContentService.createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}
