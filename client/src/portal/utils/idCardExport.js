// Draws the virtual employee ID card (front + back) straight onto a <canvas>,
// so the download looks the same as the on-screen card without screenshotting
// the page. Used for the "Image" (PNG) and "PDF" downloads in IdCardModal.
import trikonLogo from '../../assets/trikon-logo.png';

const W = 540; // 54 mm x 10
const H = 860; // 86 mm x 10
const FOREST = '#0d5965';
const LIME = '#fddb91';

const fmtDate = (d) =>
  d
    ? new Date(`${String(d).slice(0, 10)}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
    : '—';

function loadImage(src) {
  return new Promise((resolve) => {
    if (!src) return resolve(null);
    const img = new Image();
    img.crossOrigin = 'anonymous'; // photo is served from the API host
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null); // fall back to initials
    img.src = src;
  });
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function fitText(ctx, text, maxWidth) {
  let t = String(text || '');
  if (ctx.measureText(t).width <= maxWidth) return t;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > maxWidth) t = t.slice(0, -1);
  return `${t}…`;
}

function drawLogoTile(ctx, logo, x, y, size) {
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.18)';
  ctx.shadowBlur = 8;
  ctx.fillStyle = '#ffffff';
  roundRect(ctx, x, y, size, size, size * 0.24);
  ctx.fill();
  ctx.restore();
  if (logo) {
    const pad = size * 0.12;
    ctx.drawImage(logo, x + pad, y + pad, size - pad * 2, size - pad * 2);
  }
}

function drawFront(ctx, profile, photo, logo) {
  const name = profile.name || '';
  const firstName = name.trim().split(/\s+/)[0] || '—';
  const initials = (name || '?').trim().split(/\s+/).map((p) => p[0]).slice(0, 2).join('').toUpperCase();

  ctx.save();
  roundRect(ctx, 0, 0, W, H, 44);
  ctx.clip();

  if (photo) {
    // object-fit: cover, anchored to the top (faces stay in frame)
    const scale = Math.max(W / photo.width, H / photo.height);
    const dw = photo.width * scale;
    const dh = photo.height * scale;
    ctx.drawImage(photo, (W - dw) / 2, 0, dw, dh);
  } else {
    const g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, '#1a5446');
    g.addColorStop(1, '#0b3b43');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.font = 'bold 150px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(initials, W / 2, H / 2);
  }

  const top = ctx.createLinearGradient(0, 0, 0, H * 0.25);
  top.addColorStop(0, 'rgba(0,0,0,0.5)');
  top.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = top;
  ctx.fillRect(0, 0, W, H * 0.25);

  const bottom = ctx.createLinearGradient(0, H * 0.5, 0, H);
  bottom.addColorStop(0, 'rgba(0,0,0,0)');
  bottom.addColorStop(0.5, 'rgba(0,0,0,0.45)');
  bottom.addColorStop(1, 'rgba(0,0,0,0.85)');
  ctx.fillStyle = bottom;
  ctx.fillRect(0, H * 0.5, W, H * 0.5);

  drawLogoTile(ctx, logo, 32, 32, 80);
  drawLogoTile(ctx, logo, W - 32 - 72, H - 40 - 72, 72);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 50px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  ctx.fillText(fitText(ctx, firstName.toUpperCase(), W - 40 - 130), 40, H - 86);
  ctx.fillStyle = 'rgba(255,255,255,0.82)';
  ctx.font = '500 24px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  ctx.fillText(fitText(ctx, profile.designation || 'Employee', W - 40 - 130), 40, H - 48);
  ctx.restore();
}

function drawBack(ctx, profile, logo) {
  ctx.save();
  roundRect(ctx, 0, 0, W, H, 44);
  ctx.clip();
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, W, H);

  // Header band
  ctx.fillStyle = FOREST;
  ctx.fillRect(0, 0, W, 150);
  drawLogoTile(ctx, logo, 36, 35, 80);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 30px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  ctx.fillText(fitText(ctx, profile.name || '—', W - 140 - 30), 136, 72);
  ctx.fillStyle = 'rgba(255,255,255,0.72)';
  ctx.font = '22px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  const sub = `${profile.designation || 'Employee'}${profile.department ? ` · ${profile.department}` : ''}`;
  ctx.fillText(fitText(ctx, sub, W - 140 - 30), 136, 106);

  const rows = [
    ['EMPLOYEE ID', profile.code],
    ['JOINING DATE', fmtDate(profile.joiningDate)],
    ['VALID THROUGH', 'No expiry'],
    ['MOBILE', profile.phone],
    ['BLOOD GROUP', profile.bloodGroup],
  ];
  let y = 205;
  rows.forEach(([label, value], i) => {
    ctx.fillStyle = '#838c9a';
    ctx.font = '600 19px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(label, 44, y + 30);
    ctx.fillStyle = '#151a22';
    ctx.font = '600 26px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(fitText(ctx, value || '—', 250), W - 44, y + 31);
    if (i < rows.length - 1) {
      ctx.fillStyle = '#eef0f3';
      ctx.fillRect(44, y + 62, W - 88, 2);
    }
    y += 72;
  });

  ctx.fillStyle = LIME;
  ctx.fillRect(0, H - 14, W, 14);
  ctx.fillStyle = '#cbd0d8';
  ctx.font = '600 18px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('TRIKON  ·  VIRTUAL ID', W / 2, H - 46);
  ctx.restore();
}

async function renderFaces(profile) {
  const [photo, logo] = await Promise.all([loadImage(profile.photo), loadImage(trikonLogo)]);
  const front = document.createElement('canvas');
  front.width = W;
  front.height = H;
  drawFront(front.getContext('2d'), profile, photo, logo);
  const back = document.createElement('canvas');
  back.width = W;
  back.height = H;
  drawBack(back.getContext('2d'), profile, logo);
  return { front, back };
}

const fileBase = (profile) => `ID-Card-${String(profile.code || profile.name || 'employee').replace(/[^\w-]+/g, '_')}`;

function triggerDownload(href, filename) {
  const a = document.createElement('a');
  a.href = href;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

// One PNG with the front and back side by side.
export async function downloadIdCardImage(profile) {
  const { front, back } = await renderFaces(profile);
  const gap = 40;
  const out = document.createElement('canvas');
  out.width = W * 2 + gap * 3;
  out.height = H + gap * 2;
  const ctx = out.getContext('2d');
  ctx.fillStyle = '#f6f7f9';
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.drawImage(front, gap, gap);
  ctx.drawImage(back, W + gap * 2, gap);
  triggerDownload(out.toDataURL('image/png'), `${fileBase(profile)}.png`);
}

// Card-size PDF (54 x 86 mm): page 1 front, page 2 back.
export async function downloadIdCardPdf(profile) {
  const { front, back } = await renderFaces(profile);
  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: [54, 86] });
  pdf.addImage(front.toDataURL('image/png'), 'PNG', 0, 0, 54, 86);
  pdf.addPage([54, 86], 'portrait');
  pdf.addImage(back.toDataURL('image/png'), 'PNG', 0, 0, 54, 86);
  pdf.save(`${fileBase(profile)}.pdf`);
}
