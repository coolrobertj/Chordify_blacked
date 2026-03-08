const http = require('http');
const fs = require('fs');
const path = require('path');
const url = require('url');
const puppeteer = require('puppeteer-extra');
const StealthPlugin = require('puppeteer-extra-plugin-stealth');
puppeteer.use(StealthPlugin());
const { getDB, getAllChords, upsertChord, close: closeDB } = require('./db');
const { ensureChordsExist, normalizeChordName } = require('./chord-generator');

const PORT = 3000;

const MIME = {
  '.html': 'text/html',
  '.js':   'application/javascript',
  '.css':  'text/css',
  '.json': 'application/json',
  '.png':  'image/png',
  '.svg':  'image/svg+xml',
};

/* Keep a browser instance alive for reuse */
let browserInstance = null;
async function getBrowser() {
  if (!browserInstance || !browserInstance.connected) {
    browserInstance = await puppeteer.launch({
      headless: 'new',
      args: ['--no-sandbox', '--disable-setuid-sandbox']
    });
  }
  return browserInstance;
}

function serveStatic(req, res) {
  const safePath = path.normalize(req.url).replace(/^(\.\.[\/\\])+/, '');
  let filePath = path.join(__dirname, safePath === '/' || safePath === '\\' ? '/index.html' : safePath);
  // Prevent directory traversal
  if (!filePath.startsWith(__dirname)) { res.writeHead(403); res.end('Forbidden'); return; }
  const ext = path.extname(filePath);
  fs.readFile(filePath, (err, data) => {
    if (err) { res.writeHead(404); res.end('Not found'); return; }
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'text/plain' });
    res.end(data);
  });
}

/* Fetch a Chordify page using headless browser to bypass Cloudflare */
async function fetchChordifyPage(targetUrl) {
  const browser = await getBrowser();
  const page = await browser.newPage();
  try {
    await page.setUserAgent(
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
    );
    await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });

    // Wait for Cloudflare challenge + page render
    await page.waitForSelector('#chords .chord, div.chord[data-handle]', { timeout: 20000 })
      .catch(() => {}); // fallback if selector doesn't appear
    // Extra wait for any remaining dynamic render
    await new Promise(r => setTimeout(r, 2000));

    // Extract data directly from the DOM
    const data = await page.evaluate(() => {
      const song = {};

      // Title from <title> tag
      const title = document.title || '';
      song.rawTitle = title.replace(/ \| Chordify.*$/i, '').replace(/ Chords.*$/i, '').replace(/ - Chordify$/i, '').trim();

      // JSON-LD metadata
      const ldScripts = document.querySelectorAll('script[type="application/ld+json"]');
      ldScripts.forEach(s => {
        try {
          const ld = JSON.parse(s.textContent);
          const graph = ld['@graph'] || [ld];
          graph.forEach(item => {
            if (item['@type'] === 'MusicComposition') {
              if (item.name) song.title = item.name;
              if (item.musicalKey) song.key = item.musicalKey;
              if (item.dateCreated) song.year = item.dateCreated;
              if (item.genre && item.genre.length) song.genre = item.genre.join(', ');
            }
            if (item['@type'] === 'MusicGroup') {
              if (item.name) song.artist = item.name;
            }
          });
        } catch (e) {}
      });

      if (!song.title) song.title = song.rawTitle;

      // BPM from text content
      const bodyText = document.body.innerText || '';
      const bpmM = bodyText.match(/BPM[\s\S]{0,20}?(\d{2,3})/i);
      if (bpmM) song.bpm = bpmM[1];

      // Bar length
      const chordsContainer = document.querySelector('#chords, .chords');
      let barLength = 4;
      if (chordsContainer) {
        const blM = chordsContainer.className.match(/barlength-(\d+)/);
        if (blM) barLength = parseInt(blM[1]);
      }
      song.barLength = barLength;

      // Extract chord sequence from DOM
      const chordEls = document.querySelectorAll('.chord[data-handle]');
      const rawChords = [];
      chordEls.forEach(el => {
        const handle = el.getAttribute('data-handle') || '';
        const label = el.querySelector('.chord-label');
        const bassLabel = el.querySelector('.bass-label');
        const name = label ? label.textContent.trim() : handle;
        const bass = bassLabel ? bassLabel.textContent.trim() : '';
        const displayName = bass ? name + '/' + bass : name;
        rawChords.push({ handle, name: displayName, i: parseInt(el.getAttribute('data-i') || '0') });
      });

      // Deduplicate: group consecutive identical chords into single entries
      // Each beat in a bar is a separate element; group them
      const chords = [];
      let i = 0;
      while (i < rawChords.length) {
        const current = rawChords[i];
        let count = 1;
        while (i + count < rawChords.length && rawChords[i + count].handle === current.handle) {
          count++;
        }
        // Express duration as fraction of a bar
        const beats = count;
        const duration = beats >= barLength ? '1' : beats + '/' + barLength;
        chords.push({ c: current.name, b: duration });
        i += count;
      }

      song.chords = chords;
      return song;
    });

    return data;
  } finally {
    await page.close();
  }
}

const server = http.createServer(async (req, res) => {
  const parsed = url.parse(req.url, true);

  if (parsed.pathname === '/api/fetch-chords' && req.method === 'POST') {
    let body = '';
    req.on('data', c => body += c);
    req.on('end', async () => {
      try {
        const { url: targetUrl } = JSON.parse(body);

        // Validate URL is from chordify.net
        const parsedUrl = new URL(targetUrl);
        if (parsedUrl.hostname !== 'chordify.net' && parsedUrl.hostname !== 'www.chordify.net') {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Only chordify.net URLs are allowed' }));
          return;
        }

        console.log('Fetching:', targetUrl);
        const data = await fetchChordifyPage(targetUrl);
        console.log('Got', data.chords?.length || 0, 'chords for', data.title);

        // Auto-generate any missing chord voicings
        if (data.chords && data.chords.length) {
          // Normalise chord names (Chordify uses superscript/subscript Unicode)
          data.chords.forEach(c => { c.c = normalizeChordName(c.c); });
          const chordNames = data.chords.map(c => c.c);
          const added = ensureChordsExist(chordNames, getAllChords, upsertChord);
          if (added > 0) console.log(`Auto-generated ${added} new chord voicing(s)`);
        }

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(data));
      } catch (e) {
        console.error('Fetch error:', e.message);
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: e.message }));
      }
    });
    return;
  }

  /* ── GET /api/chord-db/:instrument ── */
  const chordDbMatch = parsed.pathname.match(/^\/api\/chord-db\/(guitar|bariuke)$/);
  if (chordDbMatch && req.method === 'GET') {
    try {
      const chords = getAllChords(chordDbMatch[1]);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(chords));
    } catch (e) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: e.message }));
    }
    return;
  }

  /* ── POST /api/chord-db  { instrument, chord_name, frets } ── */
  if (parsed.pathname === '/api/chord-db' && req.method === 'POST') {
    let body = '';
    req.on('data', c => body += c);
    req.on('end', () => {
      try {
        const { instrument, chord_name, frets, voicing_index } = JSON.parse(body);
        if (!['guitar', 'bariuke'].includes(instrument) || !chord_name || !Array.isArray(frets)) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Invalid payload' }));
          return;
        }
        upsertChord(instrument, chord_name, frets, voicing_index || 0);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true }));
      } catch (e) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: e.message }));
      }
    });
    return;
  }

  serveStatic(req, res);
});

server.listen(PORT, () => {
  getDB(); // Initialize DB + seed on first run
  console.log(`Chordify viewer running at http://localhost:${PORT}`);
});

// Clean up browser + DB on exit
process.on('SIGINT', async () => {
  if (browserInstance) await browserInstance.close();
  closeDB();
  process.exit();
});
