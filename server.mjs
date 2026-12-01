// Tez
import { createServer } from 'node:http';
import { createReadStream, existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { contentTypes, recordView } from './hosting/common.mjs';

const base = dirname(fileURLToPath(import.meta.url));
const root = realpathSync(existsSync(join(base, 'dist/index.html')) ? join(base, 'dist') : base);
const db = new DatabaseSync(process.env.VIEWS_DB || join(base, 'views.sqlite'));
db.exec(readFileSync(join(base, 'drizzle/0000_views.sql'), 'utf8'));
db.exec('PRAGMA busy_timeout=5000');
const increment = db.prepare(recordView);

createServer((req, res) => {
  try {
    const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    if (pathname === '/api/views') {
      if (req.method !== 'POST') { res.writeHead(405, {Allow:'POST'}).end(); return; }
      const row = increment.get();
      res.writeHead(200, {'Content-Type':'application/json', 'Cache-Control':'no-store'});
      res.end(JSON.stringify(row));
      return;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, {Allow:'GET, HEAD'}).end();
      return;
    }
    const name = pathname === '/' ? '/index.html' : pathname;
    const type = contentTypes[extname(name).toLowerCase()];
    const allowed = /^\/(?:index\.html|page\.html|script\.js|api\.js|style\.css|favorites\.json|media\/[\w .@/()-]+)$/.test(name);
    const file = resolve(root, '.' + name);
    if (!allowed || !type || !existsSync(file) || !realpathSync(file).startsWith(root + sep) || !statSync(file).isFile()) {
      res.writeHead(404).end();
      return;
    }
    const size = statSync(file).size;
    const range = req.headers.range?.match(/^bytes=(\d+)-(\d*)$/);
    const start = range ? Number(range[1]) : 0;
    const end = range?.[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
    if (range && (start > end || start >= size)) {
      res.writeHead(416, {'Content-Range': 'bytes */' + size}).end();
      return;
    }
    const headers = {'Content-Type':type, 'Content-Length':end-start+1, 'Accept-Ranges':'bytes', 'X-Content-Type-Options':'nosniff'};
    if (range) headers['Content-Range'] = 'bytes ' + start + '-' + end + '/' + size;
    res.writeHead(range ? 206 : 200, headers);
    if (req.method === 'HEAD' || size === 0) res.end();
    else createReadStream(file, {start, end}).on('error', () => res.destroy()).pipe(res);
  } catch (err) {
    res.writeHead(err instanceof URIError ? 400 : 503).end();
  }
}).listen(Number(process.env.PORT || 4173), process.env.HOST || '127.0.0.1', function () {
  console.log('http://' + this.address().address + ':' + this.address().port);
});
