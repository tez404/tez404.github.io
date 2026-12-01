// Tez
export const profile = {
  nickname: 'Tez',
  backgroundVideo: './media/BKGD.mp4',
  discordId: '1576240611005173982',
  socials: { Discord: 'https://discord.com/users/1576240611005173982', X: 'https://x.com/tez_wtf', Telegram: 'https://t.me/userx14', GitHub: 'https://github.com/tez404', Steam: 'https://steamcommunity.com/id/tez404/', Roblox: 'https://www.roblox.com/pt/users/9656477794/profile', Spotify: 'https://open.spotify.com/user/31lvmj4535fahtes6ullqwspcdby' },
  favoritesUrl: './favorites.json'
};

async function json(url, options = {}) {
  const response = await fetch(url, {
    cache: 'no-cache',
    signal: AbortSignal.timeout(5000),
    ...options
  });
  if (!response.ok) throw new Error(String(response.status));
  return response.json();
}

export async function countView() {
  const data = await json('./api/views', { method: 'POST' });
  if (!Number.isSafeInteger(data.views)) throw new Error('Contagem inválida');
  return data.views;
}

export async function getPresence() {
  if (!/^\d{17,20}$/.test(profile.discordId)) return { state: 'setup' };
  const { success, data } = await json('https://api.lanyard.rest/v1/users/' + profile.discordId);
  if (!success || !data) throw new Error('Presença indisponível');
  const track = data.listening_to_spotify && data.spotify ? data.spotify : null;
  const activities = [];
  if (track) activities.push({track});
  for (const activity of data.activities ?? []) {
    if (activities.length === 2) break;
    if (![0, 1, 2, 3, 5].includes(activity.type) || !activity.name) continue;
    if (track && activity.type === 2 && activity.name.toLowerCase() === 'spotify') continue;
    if (activities.some(item => item.activity?.type === activity.type && item.activity.name === activity.name)) continue;
    activities.push({activity});
  }
  return {state:'ready', activities};
}
export async function getFavorites() {
  const tracks = await json(profile.favoritesUrl);
  if (!Array.isArray(tracks)) throw new Error('Lista inválida');
  return tracks.slice(0, 5);
}
