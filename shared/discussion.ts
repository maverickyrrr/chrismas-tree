export const replyLimit = 300;
export interface Reply {
  id: number; parentId: number | null; author: string; message: string; createdAt: number;
  parentAuthor: string | null; parentMessage: string | null;
}
export interface ReplyPage { replies: Reply[]; more: boolean }
