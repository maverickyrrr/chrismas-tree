export const musicPath = '/api/music';
export const musicAdminPath = musicPath + '/admin';
export const musicAudioPath = musicPath + '/audio/';
export const maxMusicBytes = 8 * 1024 * 1024;

export type SharedTrack = { id: string; title: string; artist: string; startedAt: number };
export type MusicStation = { now: number; tracks: SharedTrack[]; signedIn: boolean; canAdmin: boolean };

export function sharedPosition(now: number, startedAt: number, duration: number) {
  return duration > 0 ? Math.max(0, (now - startedAt) / 1000) % duration : 0;
}
