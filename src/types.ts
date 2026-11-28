export type UserRole = 'author' | 'reader';

export interface AppUser {
  uid: string;
  name: string;
  email: string;
  role: UserRole;
  hasPreviousBooks: boolean;
  previousBooksNote?: string;
  bio?: string;
  createdAtMs: number;
}

export type BookVisibility = 'public' | 'private';

export type BookSourceFormat = 'epub' | 'pdf' | 'text-pdf' | 'text-epub';

export interface BookChapter {
  id: string;
  title: string;
  order: number;
  paragraphs: string[];
}

export interface BookComment {
  id: string;
  bookId: string;
  bookTitle: string;
  authorId: string;
  visibility: BookVisibility;
  readerUid: string;
  readerName: string;
  rating: number;
  text: string;
  createdAtMs: number;
}

export interface BookSummary {
  id: string;
  title: string;
  authorId: string;
  authorName: string;
  description: string;
  coverDataUrl: string;
  fileUrl?: string;
  sourceFormat?: BookSourceFormat;
  visibility: BookVisibility;
  chaptersCount: number;
  chapterTitles: string[];
  createdAtMs: number;
}

export interface FullBook extends BookSummary {
  chapters: BookChapter[];
  comments: BookComment[];
}
