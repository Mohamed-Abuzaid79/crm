// charts.js — dependency-free SVG charts (bars, donut, line) that follow the brand palette.
import { esc, fmtNum } from './ui.js?v=21';

const C = { navy: '#00142D', navy2: '#0A2E52', gold: '#C99F4C', gold2: '#E8C984', silver: '#BCC0C7', blue: '#2C6CB0', green: '#1B7A4B', red: '#B4342B', amber: '#A96A0B' };
const PALETTE = [C.navy2, C.gold, C.blue, C.green, C.amber, C.red, '#6B4C9A', '#3A8F8F', '#8A6A3F', C.silver];

export function barList(data, { valueFmt = (v) => fmtNum(v), max } = {}) {
  if (!data.length) return '<p class="muted small">—</p>';
  const top = max || Math.max(...data.map((d) => d.value)) || 1;
  return `<ul class="barlist">${data.map((d, i) => `
    <li>
      <span class="bl-label" title="${esc(d.label)}">${esc(d.label)}</span>
      <span class="bl-track"><span class="bl-fill" style="width:${Math.max(2, (d.value / top) * 100)}%;background:${d.color || PALETTE[i % PALETTE.length]}"></span></span>
      <span class="bl-value">${esc(valueFmt(d.value))}</span>
    </li>`).join('')}</ul>`;
}

export function donut(data, { size = 168, thickness = 22, centerLabel = '', centerValue = '' } = {}) {
  const total = data.reduce((s, d) => s + d.value, 0);
  if (!total) return '<p class="muted small">—</p>';
  const r = (size - thickness) / 2;
  const circ = 2 * Math.PI * r;
  let acc = 0;
  const segs = data.map((d, i) => {
    const frac = d.value / total;
    const dash = `${frac * circ} ${circ - frac * circ}`;
    const off = -acc * circ;
    acc += frac;
    return `<circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${d.color || PALETTE[i % PALETTE.length]}"
      stroke-width="${thickness}" stroke-dasharray="${dash}" stroke-dashoffset="${off}" transform="rotate(-90 ${size / 2} ${size / 2})"><title>${esc(d.label)}: ${fmtNum(d.value)}</title></circle>`;
  }).join('');
  const legend = data.map((d, i) => `<li><span class="dot" style="background:${d.color || PALETTE[i % PALETTE.length]}"></span>${esc(d.label)} <b>${fmtNum(d.value)}</b></li>`).join('');
  return `<div class="donut-wrap"><svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" role="img">
    ${segs}
    <text x="50%" y="47%" text-anchor="middle" class="donut-value">${esc(centerValue || fmtNum(total))}</text>
    <text x="50%" y="60%" text-anchor="middle" class="donut-label">${esc(centerLabel)}</text>
  </svg><ul class="donut-legend">${legend}</ul></div>`;
}

export function lineChart(series, { width = 640, height = 220, labels = [], valueFmt = (v) => fmtNum(v) } = {}) {
  if (!series.length || !series[0].values.length) return '<p class="muted small">—</p>';
  const pad = { l: 46, r: 12, t: 12, b: 26 };
  const w = width - pad.l - pad.r;
  const h = height - pad.t - pad.b;
  const all = series.flatMap((s) => s.values);
  const maxV = Math.max(...all, 1);
  const n = series[0].values.length;
  const x = (i) => pad.l + (n === 1 ? w / 2 : (i / (n - 1)) * w);
  const y = (v) => pad.t + h - (v / maxV) * h;
  const paths = series.map((s, si) => {
    const color = s.color || PALETTE[si % PALETTE.length];
    const d = s.values.map((v, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
    const area = `${d} L${x(n - 1)},${pad.t + h} L${x(0)},${pad.t + h} Z`;
    return `<path d="${area}" fill="${color}" opacity=".08"></path><path d="${d}" fill="none" stroke="${color}" stroke-width="2.2" stroke-linejoin="round"></path>
      ${s.values.map((v, i) => `<circle cx="${x(i)}" cy="${y(v)}" r="2.6" fill="${color}"><title>${esc(labels[i] || '')}: ${valueFmt(v)}</title></circle>`).join('')}`;
  }).join('');
  const grid = [0, 0.25, 0.5, 0.75, 1].map((f) => {
    const yy = pad.t + h - f * h;
    return `<line x1="${pad.l}" x2="${pad.l + w}" y1="${yy}" y2="${yy}" stroke="#e9edf2" stroke-width="1"></line>
      <text x="${pad.l - 6}" y="${yy + 3.5}" text-anchor="end" class="axis">${valueFmt(maxV * f)}</text>`;
  }).join('');
  const xlabels = labels.map((l, i) => (i % Math.ceil(n / 8) === 0 ? `<text x="${x(i)}" y="${height - 6}" text-anchor="middle" class="axis">${esc(l)}</text>` : '')).join('');
  return `<svg viewBox="0 0 ${width} ${height}" class="linechart" role="img">${grid}${paths}${xlabels}</svg>`;
}

export function columnChart(data, { height = 180, valueFmt = (v) => fmtNum(v) } = {}) {
  if (!data.length) return '<p class="muted small">—</p>';
  const max = Math.max(...data.map((d) => d.value), 1);
  return `<div class="columns" style="height:${height}px">${data.map((d, i) => `
    <div class="col" title="${esc(d.label)}: ${valueFmt(d.value)}">
      <div class="col-bar" style="height:${Math.max(2, (d.value / max) * 100)}%;background:${d.color || PALETTE[i % PALETTE.length]}"></div>
      <span class="col-label">${esc(d.label)}</span>
    </div>`).join('')}</div>`;
}
