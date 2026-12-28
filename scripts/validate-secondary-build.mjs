import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';

const root = new URL('../dist/', import.meta.url);
const read = (name) => readFileSync(new URL(name, root));
const manifest = JSON.parse(read('manifest-secondary.webmanifest').toString('utf8'));
const html = read('index.html').toString('utf8');

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

assert(manifest.id === '/gestao-3-0-secondary', 'Secondary app ID is incorrect');
assert(manifest.name === 'Gestão Pessoal' && manifest.short_name === 'Gestão Pessoal', 'Secondary app name is incorrect');
assert(html.includes('<title>Gestão Pessoal</title>'), 'Secondary page title is incorrect');
assert(manifest.display === 'standalone', 'Secondary PWA must open standalone');
assert(manifest.start_url.startsWith('/'), 'Secondary start URL must be same-origin');
assert(html.includes('/manifest-secondary.webmanifest'), 'HTML is not linked to secondary manifest');
assert(html.includes('/gestao-secondary-icon-192.png'), 'Apple touch icon is not the secondary PNG');
assert(!html.includes('href="/manifest.webmanifest?v=4"'), 'Primary manifest still active');

for (const size of [192, 512]) {
  const name = `gestao-secondary-icon-${size}.png`;
  const png = read(name);
  assert(png.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])), `${name}: invalid PNG signature`);
  assert(png.readUInt32BE(16) === size && png.readUInt32BE(20) === size, `${name}: invalid dimensions`);
  assert(manifest.icons.some((icon) => icon.src === '/' + name && icon.sizes === `${size}x${size}`), `${name}: missing from manifest`);
}

console.log('Secondary PWA: manifest, installable icons and HTML identity validated.');

// The approved purchase editor must carry its CSS with its JS, including the critical grid.
const cardChunks = readdirSync(new URL('assets/',root)).filter(name=>name.endsWith('.js')).map(name=>read('assets/'+name).toString('utf8'));
assert(cardChunks.some(source=>source.includes('purchase-edit-layout') && source.includes('purchase-edit-summary__identity') && source.includes('grid-template-columns:minmax(250px,.85fr) minmax(0,2fr)!important') && source.includes('purchase-edit-fields')), 'Purchase editor presentation missing from JavaScript bundle');
console.log('Secondary PWA: purchase editor styling bundled with its component.');

assert(cardChunks.some(source=>source.includes('statement-approved-controls') && source.includes('statement-approved-movements') && source.includes('grid-template-columns:minmax(180px,1.18fr) repeat(3,minmax(0,1fr))') && source.includes('--category-accent:#06aab5')), 'Approved invoice styling missing from JavaScript bundle');
console.log('Secondary PWA: approved invoice layout and category colors bundled.');

 // A failed JavaScript download must never leave the initial personal app shell blank.
const startupScript = [...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(match=>match[1]).find(source=>source.includes('gestao-startup-recovery'));
assert(html.includes('id="gestao-startup"') && html.includes('id="gestao-startup-retry"') && startupScript, 'Recoverable startup markup is missing');
const startupEvents = {};
const startupMessage = { textContent: '' };
const startupButton = { hidden: true, addEventListener() {} };
const stored = new Map();
let reloads = 0;
const sandbox = {
 document: { getElementById: id=>id==='gestao-startup-message'?startupMessage:id==='gestao-startup-retry'?startupButton:{} },
 window: { location:{href:'https://example.invalid/?source=pwa',replace(){reloads++;}},addEventListener(type,fn){startupEvents[type]=fn;},setTimeout(){} },
 sessionStorage:{getItem:key=>stored.get(key)??null,setItem:(key,value)=>stored.set(key,value)},
 URL,Date,JSON,
};
runInNewContext(startupScript,sandbox);
startupEvents.error({target:{tagName:'SCRIPT',src:'https://example.invalid/assets/old.js'}});
assert(reloads===1 && !startupButton.hidden, 'Startup must offer recovery and attempt a fresh navigation after a script fails');
runInNewContext(startupScript,sandbox);
startupEvents.error({target:{tagName:'SCRIPT',src:'https://example.invalid/assets/old.js'}});
assert(reloads===1, 'Startup recovery must not reload indefinitely');
console.log('Secondary PWA: startup failure fallback and bounded reload validated.');
