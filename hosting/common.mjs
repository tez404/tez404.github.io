export const recordView = `INSERT INTO site_views (id, views) VALUES (1, 1)
  ON CONFLICT(id) DO UPDATE SET views = site_views.views + 1
  RETURNING views`;

export const contentTypes = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.png': 'image/png', '.webp': 'image/webp', '.mp3': 'audio/mpeg',
  '.mp4': 'video/mp4', '.woff2': 'font/woff2', '.ico': 'image/x-icon'
};
