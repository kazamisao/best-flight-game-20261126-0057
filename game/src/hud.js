// The cockpit HUD and the menu / result overlays. DOM only, no three.js.
// Instruments are lit amber on dark glass so they read at a glance in a
// screenshot: altitude, speed and heading big, fuel and gear always visible.
import { MISSIONS, approachLimits } from './missions.js';

let els = {};

export function initHud() {
  els = {
    alt: document.getElementById('hud-alt'),
    spd: document.getElementById('hud-spd'),
    hdg: document.getElementById('hud-hdg'),
    compass: document.getElementById('hud-compass'),
    fuelFill: document.getElementById('hud-fuel-fill'),
    fuelText: document.getElementById('hud-fuel-text'),
    gear: document.getElementById('hud-gear'),
    cargo: document.getElementById('hud-cargo'),
    approach: document.getElementById('hud-approach'),
    mission: document.getElementById('hud-mission'),
    timer: document.getElementById('hud-timer'),
    waypoint: document.getElementById('hud-waypoint-text'),
    arrow: document.getElementById('hud-arrow'),
    banner: document.getElementById('banner'),
    menu: document.getElementById('menu'),
    panel: document.getElementById('panel'),
    panelTitle: document.getElementById('panel-title'),
    panelBody: document.getElementById('panel-body'),
    stall: document.getElementById('hud-stall'),
  };
  drawCompass(0);
}

function drawCompass(headingDeg) {
  const c = els.compass;
  if (!c) return;
  const ctx = c.getContext('2d');
  const w = c.width, h = c.height;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#f2e3c6';
  ctx.font = 'bold 13px monospace';
  ctx.textAlign = 'center';
  const labels = [[0, 'N'], [45, 'NE'], [90, 'E'], [135, 'SE'], [180, 'S'], [225, 'SW'], [270, 'W'], [315, 'NW']];
  for (let d = -60; d <= 60; d += 5) {
    const deg = ((Math.round(headingDeg) + d) % 360 + 360) % 360;
    const x = w / 2 + (d / 60) * (w / 2 - 8);
    const isMajor = deg % 45 === 0;
    const isMid = deg % 15 === 0;
    ctx.fillRect(x, isMajor ? 4 : 10, 1, isMajor ? 14 : isMid ? 9 : 5);
    if (isMajor) {
      const label = labels.find(([v]) => v === deg);
      if (label) ctx.fillText(label[1], x, h - 4);
    }
  }
  ctx.fillStyle = '#ffb347';
  ctx.beginPath();
  ctx.moveTo(w / 2 - 6, 0); ctx.lineTo(w / 2 + 6, 0); ctx.lineTo(w / 2, 7);
  ctx.fill();
}

function fmt(n, digits = 0) {
  return n.toLocaleString('en-US', { maximumFractionDigits: digits, minimumFractionDigits: digits });
}

/** Called every frame while flying. `s` is the live game snapshot. */
export function updateHud(s) {
  if (!els.alt) return;
  els.alt.textContent = fmt(Math.max(0, s.altitude));
  els.spd.textContent = fmt(s.speed);
  els.hdg.textContent = String(Math.round(s.headingDeg)).padStart(3, '0');
  drawCompass(s.headingDeg);
  const fuelPct = Math.round(s.fuel * 100);
  els.fuelFill.style.width = `${fuelPct}%`;
  els.fuelFill.style.background = s.fuel < 0.2 ? '#e07856' : '#ffb347';
  els.fuelText.textContent = `FUEL ${fuelPct}%`;
  els.gear.textContent = `GEAR ${Math.round(s.gearHealth)}%`;
  els.gear.style.color = s.gearHealth < 40 ? '#e07856' : '#f2e3c6';
  els.cargo.textContent = `CARGO $${fmt(s.cargoValue)} · ${Math.round(s.cargoHealth)}%`;
  // The same landing numbers the judge uses, live in the cockpit.
  els.approach.textContent = s.approach
    ? `PENDEKATAN ${s.approach.minSpeed}–${s.approach.maxSpeed} m/s · TURUN ≤${s.approach.maxVy} m/s`
    : '';
  els.mission.textContent = s.mission ? s.mission.title : 'TERBANG BEBAS';
  els.timer.textContent = s.mission && s.mission.timeLimitSec !== null
    ? `⏱ ${fmt(Math.max(0, s.mission.timeLimitSec - s.elapsed))}s`
    : s.mission ? 'TANPA BATAS WAKTU' : '';
  if (s.target) {
    els.waypoint.textContent = `${s.target.name} · ${fmt(s.target.distance)} m`;
    els.arrow.style.transform = `rotate(${s.target.bearingDeg}deg)`;
  } else {
    els.waypoint.textContent = '';
    els.arrow.style.transform = 'rotate(0deg)';
  }
  els.stall.style.visibility = s.stalled ? 'visible' : 'hidden';
  els.banner.style.visibility = s.banner ? 'visible' : 'hidden';
  if (s.banner) {
    els.banner.textContent = s.banner;
    els.banner.className = `panel banner ${s.bannerKind || ''}`;
  }
}

export function showMenu() {
  els.menu.style.display = 'flex';
  els.panel.style.display = 'none';
}

export function hideMenu() {
  els.menu.style.display = 'none';
}

/** Fill the mission cards on the title screen. */
export function buildMissionCards(onPick, onFreeFlight) {
  const wrap = document.getElementById('mission-cards');
  wrap.innerHTML = '';
  MISSIONS.forEach((m, i) => {
    const card = document.createElement('button');
    const lim = approachLimits(m);
    card.className = 'mission-card';
    card.innerHTML = `<span class="mission-key">${i + 1}</span>
      <span class="mission-title">${m.title}</span>
      <span class="mission-brief">${m.brief}</span>
      <span class="mission-meta">Muatan ${m.cargoKg} kg · Nilai $${m.baseValue.toLocaleString('en-US')}
      ${m.timeLimitSec ? ` · Batas ${m.timeLimitSec}s` : ' · Tanpa batas waktu'}</span>
      <span class="mission-meta">Sentuh ${lim.minSpeed}–${lim.maxSpeed} m/s · turun ≤${lim.maxVy} m/s · stall ${lim.stallSpeed} m/s</span>`;
    card.addEventListener('click', () => onPick(m.id));
    wrap.appendChild(card);
  });
  const free = document.createElement('button');
  free.className = 'mission-card free';
  free.innerHTML = `<span class="mission-key">F</span>
    <span class="mission-title">Terbang Bebas</span>
    <span class="mission-brief">Jelajahi punggung gunung tanpa misi. Latih pendekatan ke tiga landasan.</span>
    <span class="mission-meta">Tanpa muatan · Tanpa batas waktu</span>`;
  free.addEventListener('click', onFreeFlight);
  wrap.appendChild(free);
}

export function showPanel(title, bodyHtml, buttons) {
  els.panelTitle.textContent = title;
  els.panelBody.innerHTML = bodyHtml;
  const old = document.getElementById('panel-buttons');
  old.innerHTML = '';
  for (const b of buttons) {
    const btn = document.createElement('button');
    btn.className = 'panel-btn';
    btn.textContent = b.label;
    btn.addEventListener('click', b.onClick);
    old.appendChild(btn);
  }
  els.panel.style.display = 'flex';
}

export function hidePanel() {
  els.panel.style.display = 'none';
}
