// Paste your deployed Google Apps Script Web App URL here.
const GOOGLE_SCRIPT_URL = "https://script.google.com/macros/s/AKfycbz_vJfQB4RXjknPehzipwPB5PARzrtm_iMK1YlTvhFGZOBYvPcP4cy_K2gW6QBRVQZL/exec";

const MAX_SCREENSHOT_BYTES = 5 * 1024 * 1024; // 5 MB
const IMAGE_MIME_PATTERN = /^image\/[a-z0-9.+-]+$/i;
const EXT_TO_MIME = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  jpe: 'image/jpeg',
  jfif: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  heic: 'image/heic',
  heif: 'image/heif',
  avif: 'image/avif',
  bmp: 'image/bmp',
  tif: 'image/tiff',
  tiff: 'image/tiff',
  ico: 'image/x-icon',
  svg: 'image/svg+xml',
  dng: 'image/x-adobe-dng',
  apng: 'image/apng'
};

const form = document.getElementById('registrationForm');
const steps = [...document.querySelectorAll('.form-step')];
const indicators = [...document.querySelectorAll('[data-step-indicator]')];
const progressBar = document.getElementById('progressBar');
const genderOtherField = document.getElementById('genderOtherField');
const genderOtherInput = form.elements.genderOther;
const emailInput = form.elements.email;
const consentError = document.getElementById('consentError');
const transactionIdInput = form.elements.transactionId;
const transactionIdError = document.getElementById('transactionIdError');
const screenshotInput = form.elements.paymentScreenshot;
const uploadBox = document.getElementById('uploadBox');
const uploadTrigger = document.getElementById('uploadTrigger');
const uploadPreview = document.getElementById('uploadPreview');
const screenshotPreviewImg = document.getElementById('screenshotPreviewImg');
const screenshotFileName = document.getElementById('screenshotFileName');
const screenshotFileSize = document.getElementById('screenshotFileSize');
const removeScreenshotBtn = document.getElementById('removeScreenshotBtn');
const screenshotError = document.getElementById('screenshotError');
const upiQrImage = document.getElementById('upiQrImage');
const qrPlaceholder = document.getElementById('qrPlaceholder');

let currentStep = 0;
let selectedScreenshot = null; // { fileName, mimeType, base64, size }

// Graceful fallback if upi-qr.png is not added yet.
if (upiQrImage && qrPlaceholder) {
  const showQrFallback = () => {
    upiQrImage.hidden = true;
    qrPlaceholder.hidden = false;
  };
  upiQrImage.addEventListener('error', showQrFallback);
  if (upiQrImage.complete && upiQrImage.naturalWidth === 0) {
    showQrFallback();
  }
}

form.elements.gender.addEventListener('change', () => {
  const isOther = form.elements.gender.value === 'Other';
  genderOtherField.hidden = !isOther;
  genderOtherInput.disabled = !isOther;
  genderOtherInput.required = isOther;
  if (!isOther) genderOtherInput.value = '';
});

emailInput.addEventListener('input', () => emailInput.setCustomValidity(''));

form.elements.consent.addEventListener('change', () => {
  if (form.elements.consent.checked) consentError.textContent = '';
});

transactionIdInput.addEventListener('input', () => {
  transactionIdInput.setCustomValidity('');
  transactionIdInput.removeAttribute('aria-invalid');
  transactionIdError.textContent = '';
});

function showStep(index, { moveFocus = false } = {}) {
  currentStep = index;
  steps.forEach((step, i) => step.classList.toggle('active', i === index));
  indicators.forEach((item, i) => {
    const isActive = i === index;
    item.classList.toggle('active', isActive);
    if (isActive) {
      item.setAttribute('aria-current', 'step');
    } else {
      item.removeAttribute('aria-current');
    }
    item.querySelector('i').textContent = i < index ? '✓' : (isActive ? '●' : '○');
  });
  progressBar.style.width = `${((index + 1) / steps.length) * 100}%`;
  if (index === 1) renderReview();
  if (moveFocus) {
    const heading = steps[index].querySelector('h3');
    if (heading) heading.focus();
  }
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
  const text = String(value || '').trim();
  return /^[A-Za-z0-9._/\- ]{6,64}$/.test(text);
}

function resolveImageMimeType(file) {
  const declared = String(file.type || '').trim().toLowerCase();
  if (declared) {
    return IMAGE_MIME_PATTERN.test(declared) ? declared : '';
  }
  const match = String(file.name || '').toLowerCase().match(/\.([a-z0-9]+)$/);
  if (match && EXT_TO_MIME[match[1]]) return EXT_TO_MIME[match[1]];
  return '';
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function setScreenshotError(message) {
  screenshotError.textContent = message;
  uploadBox.classList.toggle('invalid', Boolean(message));
  if (message) {
    screenshotInput.setAttribute('aria-invalid', 'true');
  } else {
    screenshotInput.removeAttribute('aria-invalid');
  }
}

function clearScreenshot() {
  selectedScreenshot = null;
  screenshotInput.value = '';
  screenshotPreviewImg.removeAttribute('src');
  screenshotPreviewImg.hidden = false;
  screenshotFileName.textContent = '';
  screenshotFileSize.textContent = '';
  uploadPreview.hidden = true;
  uploadTrigger.hidden = false;
}

function handleScreenshotFile(file) {
  setScreenshotError('');
  if (!file) {
    clearScreenshot();
    return;
  }
  const mimeType = resolveImageMimeType(file);
  if (!mimeType) {
    clearScreenshot();
    setScreenshotError('Only image files are allowed. Videos, PDFs, audio, and other files are not permitted. All image formats are supported.');
    return;
  }
  if (file.size === 0) {
    clearScreenshot();
    setScreenshotError('The selected file is empty. Please choose another screenshot.');
    return;
  }
  if (file.size > MAX_SCREENSHOT_BYTES) {
    clearScreenshot();
    setScreenshotError('Screenshot must be 5 MB or smaller. Please upload a smaller image.');
    return;
  }

  const reader = new FileReader();
  reader.onload = () => {
    const dataUrl = String(reader.result || '');
    const commaIndex = dataUrl.indexOf(',');
    if (commaIndex === -1) {
      clearScreenshot();
      setScreenshotError('Could not read the image file. Please try again.');
      return;
    }
    selectedScreenshot = {
      fileName: file.name || 'payment-screenshot.png',
      mimeType,
      base64: dataUrl.slice(commaIndex + 1),
      size: file.size
    };
    screenshotFileName.textContent = selectedScreenshot.fileName;
    screenshotFileSize.textContent = `${formatBytes(file.size)} · Ready to upload`;
    screenshotPreviewImg.hidden = false;
    screenshotPreviewImg.src = dataUrl;
    uploadTrigger.hidden = true;
    uploadPreview.hidden = false;
  };
  reader.onerror = () => {
    clearScreenshot();
    setScreenshotError('Could not read the image file. Please try another screenshot.');
  };
  reader.readAsDataURL(file);
}

screenshotPreviewImg.addEventListener('error', () => {
  screenshotPreviewImg.hidden = true;
});

screenshotInput.addEventListener('change', () => {
  const file = screenshotInput.files && screenshotInput.files[0];
  handleScreenshotFile(file);
});

removeScreenshotBtn.addEventListener('click', () => {
  clearScreenshot();
  setScreenshotError('');
  screenshotInput.focus();
});

['dragenter', 'dragover'].forEach(eventName => {
  uploadBox.addEventListener(eventName, event => {
    event.preventDefault();
    uploadBox.classList.add('dragover');
  });
});

['dragleave', 'drop'].forEach(eventName => {
  uploadBox.addEventListener(eventName, event => {
    event.preventDefault();
    if (eventName === 'dragleave' && uploadBox.contains(event.relatedTarget)) return;
    uploadBox.classList.remove('dragover');
  });
});

uploadBox.addEventListener('drop', event => {
  const file = event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0];
  if (file) handleScreenshotFile(file);
});

function validateStep(index) {
  if (index === 0) {
    emailInput.setCustomValidity('');
    emailInput.value = emailInput.value.trim();
    const fields = [...steps[0].querySelectorAll('input, select')];
    for (const field of fields) {
      if (!field.checkValidity()) {
        field.reportValidity();
        field.focus();
        return false;
      }
      if (field === emailInput && !isValidEmail(emailInput.value)) {
        emailInput.setCustomValidity('Enter a valid email address (for example, name@example.com).');
        emailInput.reportValidity();
        emailInput.focus();
        return false;
      }
    }
    const phone = form.elements.phone.value.replace(/\D/g, '');
    if (phone.length < 10 || phone.length > 13) {
      form.elements.phone.setCustomValidity('Enter a valid phone number.');
      form.elements.phone.reportValidity();
      form.elements.phone.setCustomValidity('');
      return false;
    }
  } else if (index === 1) {
    if (!form.elements.consent.checked) {
      consentError.textContent = 'Please confirm the information before proceeding to payment.';
      form.elements.consent.focus();
      return false;
    }
    consentError.textContent = '';
  } else if (index === 2) {
    transactionIdInput.value = transactionIdInput.value.trim();
    if (!isValidTransactionId(transactionIdInput.value)) {
      transactionIdInput.setAttribute('aria-invalid', 'true');
      transactionIdError.textContent = 'Please enter a valid Transaction ID / UTR (6–64 characters).';
      transactionIdInput.focus();
      return false;
    }
    transactionIdInput.removeAttribute('aria-invalid');
    transactionIdError.textContent = '';

    if (!selectedScreenshot) {
      setScreenshotError('Please upload a screenshot of your payment transaction.');
      screenshotInput.focus();
      return false;
    }
    setScreenshotError('');
  }
  return true;
}

document.querySelectorAll('[data-next]').forEach(button => button.addEventListener('click', () => {
  if (validateStep(currentStep)) showStep(Math.min(currentStep + 1, steps.length - 1), { moveFocus: true });
}));
document.querySelectorAll('[data-back]').forEach(button => button.addEventListener('click', () => {
  showStep(Math.max(currentStep - 1, 0), { moveFocus: true });
}));

function escapeHTML(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
}

function getData() {
  const formData = new FormData(form);
  formData.delete('paymentScreenshot');
  const data = Object.fromEntries(formData.entries());
  data.consent = form.elements.consent.checked;
  data.email = String(data.email || '').trim();
  data.transactionId = String(data.transactionId || '').trim();
  return data;
}

function renderReview() {
  const data = getData();
  const rows = [
    ['NAME', data.fullName], ['COLLEGE CURRENTLY STUDYING', data.college],
    ['GENDER', data.gender === 'Other' ? `Other: ${data.genderOther}` : data.gender],
    ['YEAR OF STUDYING', data.year],
    ['EMAIL ADDRESS', data.email], ['PHONE NUMBER', data.phone], ['DEPARTMENT', data.department]
  ];
  document.getElementById('reviewCard').innerHTML = rows.map(([label, value]) =>
    `<div class="review-row"><span>${escapeHTML(label)}</span><strong>${escapeHTML(value)}</strong></div>`
  ).join('');
}

form.addEventListener('submit', async event => {
  event.preventDefault();
  if (!validateStep(0)) {
    showStep(0);
    return;
  }
  if (!validateStep(1)) {
    showStep(1);
    return;
  }
  if (!validateStep(2)) {
    showStep(2);
    return;
  }

  const button = document.getElementById('submitButton');
  const original = button.innerHTML;
  button.disabled = true;
  button.innerHTML = 'UPLOADING &amp; SUBMITTING…';

  const payload = getData();
  payload.paymentScreenshot = {
    fileName: selectedScreenshot.fileName,
    mimeType: selectedScreenshot.mimeType,
    base64: selectedScreenshot.base64
  };

  try {
    if (GOOGLE_SCRIPT_URL.includes('PASTE_YOUR')) {
      // Preview mode: do not pretend that a registration was saved.
      alert('The design is ready, but the Google Forms connection is not configured yet. Follow the README to connect it.');
      button.disabled = false;
      button.innerHTML = original;
      return;
    }
    const response = await fetch(GOOGLE_SCRIPT_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload)
    });
    const result = await response.json();
    if (!response.ok || !result.success) throw new Error(result.message || 'Could not submit registration.');
    form.hidden = true;
    document.querySelector('.progress-track').hidden = true;
    document.querySelector('.steps-panel').hidden = true;
    document.getElementById('successState').hidden = false;
  } catch (error) {
    alert(`Registration was not confirmed: ${error.message}. Please try again or contact the event team.`);
    button.disabled = false;
    button.innerHTML = original;
  }
});
