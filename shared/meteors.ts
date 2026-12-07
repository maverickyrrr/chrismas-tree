export const meteorIntervalMs = 10_000;
export const meteorNameLimit = 24;
export const meteorTails = ['sparks', 'stardust', 'aurora'] as const;
export const meteorDirections = ['alternate', 'left', 'right'] as const;

export type MeteorTail = typeof meteorTails[number];
export type MeteorDirection = typeof meteorDirections[number];
export type MeteorAppearance = { name: string; seed: number; tail: MeteorTail; direction: MeteorDirection };
export type Meteor = MeteorAppearance & { id: number };
export type MeteorSky = { now: number; flights: { slot: number; meteor: Meteor }[] };
export type MeteorOwner = { signedIn: boolean; meteor: Meteor | null };
export type MeteorSettings = Pick<MeteorAppearance, 'name' | 'tail' | 'direction'>;

export const meteorStyles: Record<MeteorTail, { label: string; detail: string }> = {
  sparks: { label: '星火', detail: '发亮的火星向两侧散开' },
  stardust: { label: '星尘', detail: '细碎光点卷成星河' },
  aurora: { label: '极光', detail: '彩色光幕随尾迹起伏' },
};
