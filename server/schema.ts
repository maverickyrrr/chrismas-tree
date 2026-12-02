import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

export const postcards = sqliteTable('postcards', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  requestKey: text('request_key').notNull().unique(),
  message: text('message').notNull(),
  author: text('author').notNull(),
  landscape: text('landscape').notNull(),
  photoKey: text('photo_key'),
  createdAt: integer('created_at').notNull(),
});
