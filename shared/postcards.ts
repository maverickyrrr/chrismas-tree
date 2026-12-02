export const landscapes = {
  lake: { title: '布莱埃斯湖畔', place: '意大利 · 布莱埃斯', image: '/postcards/lake.webp' },
  aurora: { title: '拉普兰极光', place: '芬兰 · 基蒂莱', image: '/postcards/aurora.webp' },
  alpine: { title: '雪峰晚照', place: '瑞士 · 采尔马特', image: '/postcards/alpine.webp' },
  lavender: { title: '花田落日', place: '法国 · 德龙', image: '/postcards/lavender.webp' },
  fjord: { title: '峡湾红屋', place: '挪威 · 罗弗敦', image: '/postcards/fjord.webp' },
  valley: { title: '山谷晨光', place: '美国 · 优胜美地', image: '/postcards/valley.webp' },
  falls: { title: '瀑布飞虹', place: '冰岛 · 斯科加瀑布', image: '/postcards/falls.webp' },
  dunes: { title: '流金沙丘', place: '摩洛哥 · 梅尔祖卡', image: '/postcards/dunes.webp' },
  coast: { title: '白崖潮声', place: '法国 · 埃特勒塔', image: '/postcards/coast.webp' },
} as const;

export type Landscape = keyof typeof landscapes;
export const landscapeKeys = Object.keys(landscapes) as Landscape[];
export const messageLimit = 160;
export const authorLimit = 20;
export interface Postcard {
  id: number;
  message: string;
  author: string;
  landscape: Landscape;
  photoKey: string | null;
  createdAt: number;
}
export interface CardPage { cards: Postcard[]; hasMore: boolean }
export const maxPhotoBytes = 600 * 1024;
export const maxPostBytes = Math.ceil(maxPhotoBytes * 4 / 3) + 4096;
export const photoRoute = '/api/postcard-photos/';
export function postcardPicture(card: Pick<Postcard, 'landscape' | 'photoKey'>) {
  return card.photoKey ? { title: '来信人的风景', place: '', image: photoRoute + card.photoKey } : landscapes[card.landscape];
}
