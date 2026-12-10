/* Instagram posts and reels on fighter profiles (owner, 9 Dec 2026).
 *
 * Input: data/instagram/instagram-embeds.csv, a snapshot of the owner's Muse export (one row per fighter the owner
 * follows, matched to the UFC roster by befn_slug). The CSV is the only place a URL comes from: nothing here searches,
 * scrapes or guesses Instagram links, and no media is downloaded. The site shows each item through Instagram's own
 * blockquote embed and embed.js, so the photos and video load from Instagram, not from Render.
 *
 * scripts/build-site.mjs calls buildInstagramEmbeds() at build time and writes the result to
 * dist/data/fighter-instagram.json, which assets/fighter-instagram.js reads. A fresh CSV committed to the repo is
 * picked up by the next Render build with no other step.
 *
 * Fighters are keyed by the slug without hyphens (igKey), which matches both Muse's slugs and the site's.
 *
 * Fail closed per row: only canonical post (/p/) and reel (/reel/) permalinks are kept. Stories, highlights, share
 * links (/s/), profile links and anything that is not https://www.instagram.com is dropped, as is a row whose slug is
 * not a plain BEFN slug.
 */
import { existsSync, readFileSync } from 'node:fs';

export const CSV_PATH = 'data/instagram/instagram-embeds.csv';
export const JSON_PATH = 'data/fighter-instagram.json';
export const COLUMNS = ['befn_slug', 'befn_fighter_name', 'instagram_username', 'post_url', 'post_date', 'post_type',
  'post_caption', 'reel_url', 'reel_date', 'reel_type', 'reel_caption'];
const CAPTION_MAX = 200;

/* RFC 4180 CSV: quoted fields, doubled quotes, commas and newlines inside quotes, CRLF or LF. */
export function parseCSV(text) {
  const rows = [];
  let row = [], field = '', quoted = false, i = 0;
  text = String(text || '').replace(/^﻿/, '');
  while (i < text.length) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i += 2; continue; }
      if (c === '"') { quoted = false; i++; continue; }
      field += c; i++; continue;
    }
    if (c === '"' && field === '') { quoted = true; i++; continue; }
    if (c === ',') { row.push(field); field = ''; i++; continue; }
    if (c === '\r' || c === '\n') {
      row.push(field); field = '';
      if (row.some(v => v !== '')) rows.push(row);
      row = [];
      i += c === '\r' && text[i + 1] === '\n' ? 2 : 1;
      continue;
    }
    field += c; i++;
  }
  if (field !== '' || row.length) { row.push(field); if (row.some(v => v !== '')) rows.push(row); }
  return rows;
}

/* The canonical permalink for a post or reel, or '' for anything else (stories, highlights, profiles, other hosts). */
export function canonicalItem(raw, kind) {
  let u;
  try { u = new URL(String(raw || '').trim()); } catch { return ''; }
  if (u.protocol !== 'https:' || u.username || u.password || u.port) return '';
  if (!['instagram.com', 'www.instagram.com'].includes(u.hostname.toLowerCase())) return '';
  // Optional profile prefix (instagram.com/<user>/p/<code>/), which Instagram's embed does not accept, is dropped.
  const m = u.pathname.match(/^(?:\/[A-Za-z0-9_.]{1,30})?\/(p|reel|reels|tv)\/([A-Za-z0-9_-]{5,40})\/?$/);
  if (!m) return '';
  const type = m[1] === 'reels' ? 'reel' : m[1];
  if (kind === 'reel' && type !== 'reel') return '';
  return 'https://www.instagram.com/' + type + '/' + m[2] + '/';
}

// Muse writes "2026-12-09 00:00:01" (UTC, from Instagram's created_at). Kept as an ISO time for Fight Talk's ordering.
const isoTime = v => { const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}(?::\d{2})?)/.exec(String(v || '').trim()); if (!m) return ''; const t = Date.parse(m[1] + 'T' + m[2] + 'Z'); return Number.isFinite(t) ? new Date(t).toISOString().replace('.000Z', 'Z') : ''; };
const isoDay = v => { const m = /^(\d{4}-\d{2}-\d{2})/.exec(String(v || '').trim()); return m && !Number.isNaN(Date.parse(m[1])) ? m[1] : ''; };
const clip = s => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > CAPTION_MAX ? s.slice(0, CAPTION_MAX - 1).trimEnd() + '…' : s; };

function item(r, kind) {
  const url = canonicalItem(r[kind + '_url'], kind);
  if (!url) return null;
  const out = { url, date: isoDay(r[kind + '_date']) };
  const at = isoTime(r[kind + '_date']);
  if (at) out.at = at;
  const type = String(r[kind + '_type'] || '').trim().toLowerCase();
  if (type) out.type = type.slice(0, 20);
  const caption = clip(r[kind + '_caption']);
  if (caption) out.caption = caption;
  return out;
}

/* CSV text -> {schema, source, snapshot, fighters:{slug:{name, username, post?, reel?}}, dropped:[...]} */
export function toEmbeds(text) {
  const rows = parseCSV(text);
  if (!rows.length) throw new Error('instagram-embeds.csv is empty');
  const head = rows[0].map(h => h.trim().toLowerCase());
  const missing = COLUMNS.filter(c => !head.includes(c));
  if (missing.length) throw new Error('instagram-embeds.csv lacks columns: ' + missing.join(', '));
  const fighters = {}, dropped = [];
  let newest = '';
  for (const cells of rows.slice(1)) {
    const r = Object.fromEntries(head.map((h, i) => [h, cells[i] ?? '']));
    const slug = String(r.befn_slug || '').trim();
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) { dropped.push({ slug, why: 'not a BEFN slug' }); continue; }
    // Muse writes the slug without hyphens ("ajfletcher"); profiles use "aj-fletcher". Both fold to the same key.
    const key = slug.replace(/-/g, '');
    if (fighters[key]) { dropped.push({ slug, why: 'duplicate slug' }); continue; }
    const post = item(r, 'post'), reel = item(r, 'reel');
    for (const k of ['post', 'reel'])
      if (String(r[k + '_url'] || '').trim() && !(k === 'post' ? post : reel)) dropped.push({ slug, why: k + '_url is not a ' + k + ' permalink' });
    if (!post && !reel) continue;
    const username = String(r.instagram_username || '').trim().replace(/^@/, '');
    fighters[key] = { name: String(r.befn_fighter_name || '').trim(), ...(/^[A-Za-z0-9_.]{1,30}$/.test(username) ? { username } : {}),
      ...(post ? { post } : {}), ...(reel ? { reel } : {}) };
    for (const d of [post?.date, reel?.date]) if (d && d > newest) newest = d;
  }
  return { schema: 1, source: CSV_PATH, newestItem: newest || null, fighters, dropped };
}

/* For build-site.mjs: the JSON text to publish, or null when the repo holds no CSV. */
export function buildInstagramEmbeds(root) {
  const file = root + '/' + CSV_PATH;
  if (!existsSync(file)) return null;
  const out = toEmbeds(readFileSync(file, 'utf8'));
  const { dropped, ...pub } = out;
  return { json: JSON.stringify(pub) + '\n', count: Object.keys(pub.fighters).length, dropped };
}
