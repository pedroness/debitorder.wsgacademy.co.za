const encoded = JSON.parse(document.querySelector('#agreement-pdf').textContent);
const binary = atob(encoded);
const bytes = new Uint8Array(binary.length);
for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);

const agreementFrame = document.querySelector('#agreement-frame');

function renderAgreement() {
  if (typeof pdfjsLib !== 'object' || !pdfjsLib.getDocument) {
    agreementFrame.textContent = 'The agreement could not be shown.';
    return;
  }
  pdfjsLib.GlobalWorkerOptions.workerSrc = agreementFrame.dataset.worker;
  const width = Math.max(280, agreementFrame.clientWidth - 24);
  pdfjsLib.getDocument({ data: bytes, isEvalSupported: false }).promise.then(async pdf => {
    agreementFrame.replaceChildren();
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
      const page = await pdf.getPage(pageNumber);
      const base = page.getViewport({ scale: 1 });
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      const viewport = page.getViewport({ scale: (width / base.width) * ratio });
      const canvas = document.createElement('canvas');
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      agreementFrame.append(canvas);
      await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
    }
  }).catch(() => {
    agreementFrame.textContent = 'The agreement could not be shown.';
  });
}

renderAgreement();

const form = document.querySelector('#confirm');
const signatureCanvas = document.querySelector('#signature-pad');
const signatureInput = form.elements.namedItem('signature');
const signatureClear = document.querySelector('#signature-clear');
const signatureError = document.querySelector('#signature-error');
const placeSigned = document.querySelector('#place-signed');
const placeSignedInput = document.querySelector('#place-signed-input');
const signedAtInput = form.elements.namedItem('signed_at');
let signing = false;
let signatureDirty = false;

if (signedAtInput) placeSignedInput.value = signedAtInput.value;

function showPlaceSigned() {
  placeSigned.hidden = !signatureDirty;
}

placeSignedInput.addEventListener('input', () => {
  if (signedAtInput) signedAtInput.value = placeSignedInput.value;
});

function fitSignature() {
  const ratio = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
  const width = Math.max(280, Math.floor(signatureCanvas.clientWidth || 600));
  const height = 160;
  if (signatureCanvas.width === Math.round(width * ratio) && signatureCanvas.height === Math.round(height * ratio)) return;
  const previous = signatureDirty ? signatureCanvas.toDataURL('image/png') : '';
  signatureCanvas.width = Math.round(width * ratio);
  signatureCanvas.height = Math.round(height * ratio);
  const ctx = signatureCanvas.getContext('2d');
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.lineWidth = 2.2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#111';
  if (!previous) return;
  const img = new Image();
  img.onload = () => ctx.drawImage(img, 0, 0, width, height);
  img.src = previous;
}

function signaturePoint(event) {
  const rect = signatureCanvas.getBoundingClientRect();
  return { x: event.clientX - rect.left, y: event.clientY - rect.top };
}

signatureCanvas.addEventListener('pointerdown', event => {
  fitSignature();
  signing = true;
  signatureCanvas.setPointerCapture(event.pointerId);
  const point = signaturePoint(event);
  const ctx = signatureCanvas.getContext('2d');
  ctx.beginPath();
  ctx.moveTo(point.x, point.y);
  event.preventDefault();
});

signatureCanvas.addEventListener('pointermove', event => {
  if (!signing) return;
  const point = signaturePoint(event);
  const ctx = signatureCanvas.getContext('2d');
  ctx.lineTo(point.x, point.y);
  ctx.stroke();
  signatureDirty = true;
  event.preventDefault();
});

function finishSignature(event) {
  if (!signing) return;
  signing = false;
  try { signatureCanvas.releasePointerCapture(event.pointerId); } catch (error) { /* already released */ }
  if (!signatureDirty) return;
  signatureInput.value = signatureCanvas.toDataURL('image/png');
  signatureError.hidden = true;
  showPlaceSigned();
}

signatureCanvas.addEventListener('pointerup', finishSignature);
signatureCanvas.addEventListener('pointercancel', finishSignature);
signatureClear.addEventListener('click', () => {
  signing = false;
  signatureDirty = false;
  signatureInput.value = '';
  showPlaceSigned();
  const ctx = signatureCanvas.getContext('2d');
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, signatureCanvas.width, signatureCanvas.height);
  ctx.restore();
});
window.addEventListener('resize', () => fitSignature());

form.addEventListener('submit', event => {
  if (signatureInput.value.startsWith('data:image/png;base64,')) return;
  event.preventDefault();
  signatureError.hidden = false;
  signatureCanvas.scrollIntoView({ behavior: 'smooth', block: 'center' });
});

document.querySelector('#review-agreement').addEventListener('click', () => {
  document.querySelector('#agreement-frame').scrollIntoView({ behavior: 'smooth', block: 'start' });
});

document.querySelector('#back-to-sign').addEventListener('click', () => {
  document.querySelector('.sign-panel').scrollIntoView({ behavior: 'smooth', block: 'start' });
});
