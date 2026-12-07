import { index, integer, sqliteTable, text, type AnySQLiteColumn } from 'drizzle-orm/sqlite-core';

export const postcards = sqliteTable('postcards', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  requestKey: text('request_key').notNull().unique(),
  message: text('message').notNull(),
  author: text('author').notNull(),
  landscape: text('landscape').notNull(),
  photoKey: text('photo_key'),
  createdAt: integer('created_at').notNull(),
});

export const replies = sqliteTable('postcard_replies', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  cardId: integer('card_id').notNull().references(() => postcards.id),
  parentId: integer('parent_id').references((): AnySQLiteColumn => replies.id),
  requestKey: text('request_key').notNull().unique(),
  message: text('message').notNull(),
  author: text('author').notNull(),
  createdAt: integer('created_at').notNull(),
}, table => [index('replies_card_order').on(table.cardId, table.id)]);

export const meteors = sqliteTable('meteors', {
  id: integer('id').primaryKey(),
  ownerId: text('owner_id').notNull().unique(),
  name: text('name').notNull(),
  seed: integer('seed').notNull().unique(),
  tail: text('tail').notNull(),
  direction: text('direction').notNull(),
  createdAt: integer('created_at').notNull(),
});

export const musicTracks = sqliteTable('music_tracks', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  artist: text('artist').notNull(),
  size: integer('size').notNull(),
  startedAt: integer('started_at').notNull(),
});
