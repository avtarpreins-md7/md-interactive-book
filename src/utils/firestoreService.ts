import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  where,
  setDoc,
  writeBatch,
  serverTimestamp,
  Timestamp,
  DocumentData,
} from 'firebase/firestore';
import { User as FirebaseUser } from 'firebase/auth';
import { ref as storageRef, uploadBytes, getDownloadURL } from 'firebase/storage';
import { db, storage, handleFirestoreError, OperationType } from '../firebase';
import {
  AppUser,
  BookChapter,
  BookComment,
  BookSourceFormat,
  BookSummary,
  BookVisibility,
  FullBook,
  PublicAuthor,
  UserRole,
} from '../types';

function toMillis(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number') return val;
  return Date.now();
}

function makeSafeId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID().replace(/-/g, '')
      : `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}_${rand}`.slice(0, 64);
}

function normalizeDisplayName(raw?: string | null): string {
  const trimmed = (raw || '').trim().slice(0, 80);
  return trimmed.length >= 2 ? trimmed : 'مؤلف';
}

function mapBookDoc(id: string, d: DocumentData): BookSummary {
  return {
    id: typeof d.id === 'string' && d.id ? d.id : id,
    title: d.title,
    authorId: d.authorId,
    authorName: d.authorName,
    description: d.description || '',
    coverDataUrl: d.coverDataUrl || '',
    fileUrl: typeof d.fileUrl === 'string' ? d.fileUrl : '',
    sourceFormat: d.sourceFormat as BookSourceFormat | undefined,
    visibility: d.visibility === 'private' ? 'private' : 'public',
    chaptersCount: Number(d.chaptersCount) || 1,
    chapterTitles: Array.isArray(d.chapterTitles) ? d.chapterTitles : [],
    createdAtMs: toMillis(d.createdAt),
  };
}

function mapAuthorDoc(id: string, d: DocumentData): PublicAuthor {
  const rawAvatar =
    typeof d.avatarUrl === 'string' && d.avatarUrl
      ? d.avatarUrl
      : typeof d.photoUrl === 'string'
      ? d.photoUrl
      : '';
  return {
    uid: typeof d.uid === 'string' && d.uid ? d.uid : id,
    name: typeof d.name === 'string' && d.name ? d.name : 'مؤلف',
    photoUrl: typeof d.photoUrl === 'string' ? d.photoUrl : '',
    avatarUrl: rawAvatar,
    hasPreviousBooks: Boolean(d.hasPreviousBooks),
    previousBooksNote: typeof d.previousBooksNote === 'string' ? d.previousBooksNote : '',
    bio: typeof d.bio === 'string' ? d.bio : '',
    visibility: d.visibility === 'private' ? 'private' : 'public',
    createdAtMs: toMillis(d.createdAt),
  };
}

/**
 * Uploads the author avatar to Firebase Storage at `avatars/{uid}.jpg`.
 * Falls back cleanly to Base64 data URL if Firebase Storage isn't active or times out.
 */
export async function uploadAuthorAvatar(
  uid: string,
  fileOrBlob: Blob,
  base64Fallback: string
): Promise<string> {
  const safeFallback = (base64Fallback || '').trim().slice(0, 195000);
  const targetRef = storageRef(storage, `avatars/${uid}.jpg`);
  try {
    const uploadPromise = (async () => {
      const snap = await uploadBytes(targetRef, fileOrBlob, {
        contentType: 'image/jpeg',
      });
      return await getDownloadURL(snap.ref);
    })();
    const timeoutPromise = new Promise<string>((_, reject) =>
      setTimeout(() => reject(new Error('Storage avatar upload timeout')), 6500)
    );
    const url = await Promise.race([uploadPromise, timeoutPromise]);
    console.info('[Storage] Avatar uploaded to avatars/' + uid + '.jpg:', url);
    return url.slice(0, 1000);
  } catch (err) {
    console.warn('[Storage] Avatar upload failed, using Base64 fallback in avatarUrl:', err);
    return safeFallback;
  }
}

async function tryUploadBookFileToStorage(
  authorUid: string,
  bookId: string,
  fileOrBlob: Blob,
  filename: string
): Promise<string> {
  const safeName = filename.replace(/[^a-zA-Z0-9._-]/g, '_') || `${bookId}.bin`;
  const targetRef = storageRef(storage, `books/${authorUid}/${bookId}/${safeName}`);
  try {
    const uploadPromise = (async () => {
      const snap = await uploadBytes(targetRef, fileOrBlob);
      return await getDownloadURL(snap.ref);
    })();
    const timeoutPromise = new Promise<string>((_, reject) =>
      setTimeout(() => reject(new Error('Storage upload timeout')), 6500)
    );
    const url = await Promise.race([uploadPromise, timeoutPromise]);
    return url.slice(0, 1000);
  } catch {
    return '';
  }
}

export async function getUserProfile(uid: string): Promise<AppUser | null> {
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) return null;
    const d = snap.data();
    const rawAvatar =
      typeof d.avatarUrl === 'string' && d.avatarUrl
        ? d.avatarUrl
        : typeof d.photoUrl === 'string'
        ? d.photoUrl
        : '';
    return {
      uid: d.uid,
      name: d.name,
      email: d.email,
      photoUrl: typeof d.photoUrl === 'string' ? d.photoUrl : '',
      avatarUrl: rawAvatar,
      role: d.role === 'author' ? 'author' : 'reader',
      hasPreviousBooks: Boolean(d.hasPreviousBooks),
      previousBooksNote: typeof d.previousBooksNote === 'string' ? d.previousBooksNote : '',
      bio: typeof d.bio === 'string' ? d.bio : '',
      createdAtMs: toMillis(d.createdAt),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveUserProfile(input: {
  uid: string;
  name: string;
  email: string;
  photoUrl?: string;
  avatarUrl?: string;
  role: UserRole;
  hasPreviousBooks: boolean;
  previousBooksNote?: string;
  bio?: string;
}): Promise<AppUser> {
  const path = `users/${input.uid}`;
  const cleanName = input.name.trim().slice(0, 80);
  const cleanEmail = input.email.trim().toLowerCase().slice(0, 160);
  const cleanPhoto = (input.photoUrl || '').trim().slice(0, 1000);
  const cleanAvatar = (input.avatarUrl || cleanPhoto || '').trim().slice(0, 195000);
  const cleanPrevNote = (input.previousBooksNote || '').trim().slice(0, 500);
  const cleanBio = (input.bio || '').trim().slice(0, 500);

  if (cleanName.length < 2) {
    throw new Error('يرجى كتابة الاسم (حرفين على الأقل).');
  }

  try {
    const userRef = doc(db, 'users', input.uid);
    const existingSnap = await getDoc(userRef);

    let savedUser: AppUser;
    if (existingSnap.exists()) {
      const updatePayload: Record<string, unknown> = {
        name: cleanName,
        role: input.role,
        hasPreviousBooks: Boolean(input.hasPreviousBooks),
        updatedAt: serverTimestamp(),
      };
      if (cleanPhoto) updatePayload.photoUrl = cleanPhoto;
      if (cleanAvatar) updatePayload.avatarUrl = cleanAvatar;
      if (cleanPrevNote) updatePayload.previousBooksNote = cleanPrevNote;
      if (cleanBio) updatePayload.bio = cleanBio;

      await setDoc(userRef, updatePayload, { merge: true });
      const refreshed = await getUserProfile(input.uid);
      if (!refreshed) throw new Error('تعذر تحديث الملف الشخصي.');
      savedUser = refreshed;
    } else {
      const createPayload: Record<string, unknown> = {
        uid: input.uid,
        name: cleanName,
        email: cleanEmail,
        role: input.role,
        hasPreviousBooks: Boolean(input.hasPreviousBooks),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (cleanPhoto) createPayload.photoUrl = cleanPhoto;
      if (cleanAvatar) createPayload.avatarUrl = cleanAvatar;
      if (cleanPrevNote) createPayload.previousBooksNote = cleanPrevNote;
      if (cleanBio) createPayload.bio = cleanBio;

      await setDoc(userRef, createPayload);
      savedUser = {
        uid: input.uid,
        name: cleanName,
        email: cleanEmail,
        photoUrl: cleanPhoto,
        avatarUrl: cleanAvatar,
        role: input.role,
        hasPreviousBooks: Boolean(input.hasPreviousBooks),
        previousBooksNote: cleanPrevNote,
        bio: cleanBio,
        createdAtMs: Date.now(),
      };
    }

    // Also ensure the public `authors/{uid}` document exists / stays updated when role === 'author'
    if (input.role === 'author') {
      const authorRef = doc(db, 'authors', input.uid);
      const authorSnap = await getDoc(authorRef);

      if (authorSnap.exists()) {
        const authorUpdate: Record<string, unknown> = {
          name: cleanName,
          hasPreviousBooks: Boolean(input.hasPreviousBooks),
          visibility: 'public',
          updatedAt: serverTimestamp(),
        };
        if (cleanPhoto) authorUpdate.photoUrl = cleanPhoto;
        if (cleanAvatar) authorUpdate.avatarUrl = cleanAvatar;
        if (cleanPrevNote) authorUpdate.previousBooksNote = cleanPrevNote;
        if (cleanBio) authorUpdate.bio = cleanBio;
        await setDoc(authorRef, authorUpdate, { merge: true });
      } else {
        const authorCreate: Record<string, unknown> = {
          uid: input.uid,
          name: cleanName,
          hasPreviousBooks: Boolean(input.hasPreviousBooks),
          visibility: 'public',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (cleanPhoto) authorCreate.photoUrl = cleanPhoto;
        if (cleanAvatar) authorCreate.avatarUrl = cleanAvatar;
        if (cleanPrevNote) authorCreate.previousBooksNote = cleanPrevNote;
        if (cleanBio) authorCreate.bio = cleanBio;
        await setDoc(authorRef, authorCreate);
      }
      console.info('[Firestore] authors/' + input.uid + ' saved with avatarUrl:', Boolean(cleanAvatar));
    }

    return savedUser;
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('{')) throw error;
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateAuthorAvatarUrl(uid: string, avatarUrl: string): Promise<string> {
  const cleanAvatar = avatarUrl.trim().slice(0, 195000);
  if (!cleanAvatar) throw new Error('رابط الصورة غير صالح.');

  try {
    const authorRef = doc(db, 'authors', uid);
    const authorSnap = await getDoc(authorRef);
    if (authorSnap.exists()) {
      await setDoc(
        authorRef,
        { avatarUrl: cleanAvatar, updatedAt: serverTimestamp() },
        { merge: true }
      );
    }

    const userRef = doc(db, 'users', uid);
    const userSnap = await getDoc(userRef);
    if (userSnap.exists()) {
      await setDoc(
        userRef,
        { avatarUrl: cleanAvatar, updatedAt: serverTimestamp() },
        { merge: true }
      );
    }
    return cleanAvatar;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `authors/${uid}`);
  }
}

/**
 * Ensures an author record exists in `authors/{uid}` right after Google sign-in or refresh.
 * Always calls `getDoc` on `authors/{uid}` FIRST and never overwrites an existing author doc unless an explicit form draft was submitted.
 */
export async function ensureAuthorDocOnLogin(
  fbUser: FirebaseUser,
  draft?: {
    name?: string;
    role?: UserRole;
    avatarUrl?: string;
    hasPreviousBooks?: boolean;
    previousBooksNote?: string;
    bio?: string;
  } | null
): Promise<AppUser> {
  const authorRef = doc(db, 'authors', fbUser.uid);
  const authorPath = `authors/${fbUser.uid}`;

  try {
    const authorSnap = await getDoc(authorRef);
    const hasSubmittedDraft = Boolean(draft && draft.name && draft.name.trim().length >= 2);
    console.info('[Firestore] ensureAuthorDocOnLogin getDoc:', {
      path: authorPath,
      exists: authorSnap.exists(),
      hasSubmittedDraft,
    });

    if (authorSnap.exists()) {
      if (hasSubmittedDraft && draft) {
        return await saveUserProfile({
          uid: fbUser.uid,
          name: draft.name!.trim(),
          email: fbUser.email || '',
          photoUrl: fbUser.photoURL || '',
          avatarUrl: draft.avatarUrl || fbUser.photoURL || '',
          role: draft.role === 'reader' ? 'reader' : 'author',
          hasPreviousBooks: Boolean(draft.hasPreviousBooks),
          previousBooksNote: draft.previousBooksNote || '',
          bio: draft.bio || '',
        });
      }

      const d = authorSnap.data();
      const resolvedAvatar =
        (typeof d.avatarUrl === 'string' && d.avatarUrl) ||
        (typeof d.photoUrl === 'string' && d.photoUrl) ||
        fbUser.photoURL ||
        '';
      let existingUser = await getUserProfile(fbUser.uid).catch(() => null);
      if (!existingUser) {
        await setDoc(doc(db, 'users', fbUser.uid), {
          uid: fbUser.uid,
          name: normalizeDisplayName(d.name || fbUser.displayName),
          email: (fbUser.email || '').trim().toLowerCase().slice(0, 160),
          ...(fbUser.photoURL || d.photoUrl
            ? { photoUrl: String(d.photoUrl || fbUser.photoURL).slice(0, 1000) }
            : {}),
          ...(resolvedAvatar ? { avatarUrl: resolvedAvatar.slice(0, 195000) } : {}),
          role: 'author',
          hasPreviousBooks: Boolean(d.hasPreviousBooks),
          ...(typeof d.previousBooksNote === 'string' && d.previousBooksNote
            ? { previousBooksNote: d.previousBooksNote.slice(0, 500) }
            : {}),
          ...(typeof d.bio === 'string' && d.bio ? { bio: d.bio.slice(0, 500) } : {}),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        existingUser = await getUserProfile(fbUser.uid).catch(() => null);
      }

      return {
        uid: fbUser.uid,
        name: existingUser?.name || normalizeDisplayName(d.name || fbUser.displayName),
        email: existingUser?.email || fbUser.email || '',
        photoUrl:
          (typeof d.photoUrl === 'string' && d.photoUrl) ||
          existingUser?.photoUrl ||
          fbUser.photoURL ||
          '',
        avatarUrl: resolvedAvatar || existingUser?.avatarUrl || '',
        role: 'author',
        hasPreviousBooks: Boolean(d.hasPreviousBooks),
        previousBooksNote:
          (typeof d.previousBooksNote === 'string' && d.previousBooksNote) ||
          existingUser?.previousBooksNote ||
          '',
        bio: (typeof d.bio === 'string' && d.bio) || existingUser?.bio || '',
        createdAtMs: toMillis(d.createdAt),
      };
    }

    // No `authors/{uid}` doc yet -> check if user doc exists, or create both cleanly
    const existingUser = await getUserProfile(fbUser.uid).catch(() => null);
    const desiredRole: UserRole =
      hasSubmittedDraft && draft?.role === 'reader' ? 'reader' : 'author';
    const emailPrefix = fbUser.email ? fbUser.email.split('@')[0] : '';
    const resolvedName = normalizeDisplayName(
      (hasSubmittedDraft ? draft?.name : existingUser?.name) || fbUser.displayName || emailPrefix
    );

    return await saveUserProfile({
      uid: fbUser.uid,
      name: resolvedName,
      email: (fbUser.email || existingUser?.email || '').trim().toLowerCase(),
      photoUrl: fbUser.photoURL || existingUser?.photoUrl || '',
      avatarUrl:
        (hasSubmittedDraft ? draft?.avatarUrl : '') ||
        existingUser?.avatarUrl ||
        fbUser.photoURL ||
        '',
      role: desiredRole,
      hasPreviousBooks: hasSubmittedDraft
        ? Boolean(draft?.hasPreviousBooks)
        : Boolean(existingUser?.hasPreviousBooks),
      previousBooksNote: hasSubmittedDraft
        ? draft?.previousBooksNote || ''
        : existingUser?.previousBooksNote || '',
      bio: hasSubmittedDraft ? draft?.bio || '' : existingUser?.bio || '',
    });
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('{')) throw error;
    handleFirestoreError(error, OperationType.GET, authorPath);
  }
}

export function subscribeToPublicAuthors(
  uid: string | null,
  onData: (authors: PublicAuthor[]) => void,
  onError?: (error: Error) => void
): () => void {
  const authorsMap = new Map<string, PublicAuthor>();
  let anyLoaded = false;

  const emit = () => {
    if (!anyLoaded) return;
    onData(Array.from(authorsMap.values()).sort((a, b) => b.createdAtMs - a.createdAtMs));
  };

  const publicQuery = query(collection(db, 'authors'), where('visibility', '==', 'public'));
  const unsubPublic = onSnapshot(
    publicQuery,
    (snap) => {
      anyLoaded = true;
      const keepIds = new Set<string>();
      snap.forEach((docSnap) => {
        keepIds.add(docSnap.id);
        authorsMap.set(docSnap.id, mapAuthorDoc(docSnap.id, docSnap.data()));
      });
      for (const existingId of Array.from(authorsMap.keys())) {
        if (!keepIds.has(existingId) && existingId !== uid) {
          authorsMap.delete(existingId);
        }
      }
      console.info('[Firestore] onSnapshot authors:', authorsMap.size);
      emit();
    },
    (error) => {
      anyLoaded = true;
      emit();
      try {
        handleFirestoreError(error, OperationType.LIST, 'authors');
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(error)));
      }
    }
  );

  let unsubMine: (() => void) | null = null;
  if (uid) {
    unsubMine = onSnapshot(
      doc(db, 'authors', uid),
      (docSnap) => {
        anyLoaded = true;
        if (docSnap.exists()) {
          authorsMap.set(docSnap.id, mapAuthorDoc(docSnap.id, docSnap.data()));
        } else {
          authorsMap.delete(uid);
        }
        emit();
      },
      (error) => {
        anyLoaded = true;
        emit();
        try {
          handleFirestoreError(error, OperationType.GET, `authors/${uid}`);
        } catch (wrapped) {
          onError?.(wrapped instanceof Error ? wrapped : new Error(String(error)));
        }
      }
    );
  }

  return () => {
    unsubPublic();
    unsubMine?.();
  };
}

export function subscribeToVisibleBooks(
  uid: string | null,
  onData: (books: BookSummary[]) => void,
  onError?: (error: Error) => void
): () => void {
  const publicMap = new Map<string, BookSummary>();
  const myMap = new Map<string, BookSummary>();
  let anyLoaded = false;

  const emit = () => {
    if (!anyLoaded) return;
    const merged = new Map<string, BookSummary>(publicMap);
    myMap.forEach((book, id) => merged.set(id, book));
    onData(Array.from(merged.values()).sort((a, b) => b.createdAtMs - a.createdAtMs));
  };

  const publicQuery = query(collection(db, 'books'), where('visibility', '==', 'public'));
  const unsubPublic = onSnapshot(
    publicQuery,
    (snap) => {
      anyLoaded = true;
      publicMap.clear();
      snap.forEach((docSnap) => {
        publicMap.set(docSnap.id, mapBookDoc(docSnap.id, docSnap.data()));
      });
      console.info('[Firestore] onSnapshot public books:', publicMap.size);
      emit();
    },
    (error) => {
      anyLoaded = true;
      emit();
      try {
        handleFirestoreError(error, OperationType.LIST, 'books');
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(error)));
      }
    }
  );

  let unsubMine: (() => void) | null = null;
  if (uid) {
    const myQuery = query(collection(db, 'books'), where('authorId', '==', uid));
    unsubMine = onSnapshot(
      myQuery,
      (snap) => {
        anyLoaded = true;
        myMap.clear();
        snap.forEach((docSnap) => {
          myMap.set(docSnap.id, mapBookDoc(docSnap.id, docSnap.data()));
        });
        console.info('[Firestore] onSnapshot my books:', myMap.size, 'uid:', uid);
        emit();
      },
      (error) => {
        anyLoaded = true;
        emit();
        try {
          handleFirestoreError(error, OperationType.LIST, `books?authorId=${uid}`);
        } catch (wrapped) {
          onError?.(wrapped instanceof Error ? wrapped : new Error(String(error)));
        }
      }
    );
  }

  return () => {
    unsubPublic();
    unsubMine?.();
  };
}

export async function fetchVisibleBooks(currentUser: AppUser | null): Promise<BookSummary[]> {
  try {
    const booksMap = new Map<string, BookSummary>();

    const publicQuery = query(collection(db, 'books'), where('visibility', '==', 'public'));
    const publicSnap = await getDocs(publicQuery);
    publicSnap.forEach((docSnap) => {
      booksMap.set(docSnap.id, mapBookDoc(docSnap.id, docSnap.data()));
    });

    if (currentUser) {
      const myQuery = query(collection(db, 'books'), where('authorId', '==', currentUser.uid));
      const mySnap = await getDocs(myQuery);
      mySnap.forEach((docSnap) => {
        booksMap.set(docSnap.id, mapBookDoc(docSnap.id, docSnap.data()));
      });
    }

    return Array.from(booksMap.values()).sort((a, b) => b.createdAtMs - a.createdAtMs);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'books');
  }
}

export async function fetchBookDetails(
  bookId: string,
  currentUser: AppUser | null
): Promise<FullBook> {
  const bookPath = `books/${bookId}`;
  try {
    const bookSnap = await getDoc(doc(db, 'books', bookId));
    if (!bookSnap.exists()) {
      throw new Error('الكتاب غير موجود.');
    }
    const d = bookSnap.data();
    const visibility: BookVisibility = d.visibility === 'private' ? 'private' : 'public';

    const chaptersCol = collection(db, 'books', bookId, 'chapters');
    const chaptersQuery =
      visibility === 'private' && currentUser
        ? query(chaptersCol, where('authorId', '==', currentUser.uid))
        : query(chaptersCol, where('visibility', '==', 'public'));
    const chaptersSnap = await getDocs(chaptersQuery);

    const chapters: BookChapter[] = chaptersSnap.docs
      .map((c) => {
        const cd = c.data();
        return {
          id: cd.id,
          title: cd.title,
          order: Number(cd.order) || 0,
          paragraphs: Array.isArray(cd.paragraphs) ? cd.paragraphs : [],
        };
      })
      .sort((a, b) => a.order - b.order);

    const commentsQuery =
      visibility === 'private' && currentUser
        ? query(
            collection(db, 'comments'),
            where('bookId', '==', bookId),
            where('authorId', '==', currentUser.uid)
          )
        : query(
            collection(db, 'comments'),
            where('bookId', '==', bookId),
            where('visibility', '==', 'public')
          );
    const commentsSnap = await getDocs(commentsQuery);
    const comments: BookComment[] = commentsSnap.docs
      .map((c) => {
        const cd = c.data();
        return {
          id: cd.id,
          bookId: cd.bookId,
          bookTitle: cd.bookTitle,
          authorId: cd.authorId,
          visibility: (cd.visibility === 'private' ? 'private' : 'public') as BookVisibility,
          readerUid: cd.readerUid,
          readerName: cd.readerName,
          rating: Number(cd.rating) || 5,
          text: cd.text,
          createdAtMs: toMillis(cd.createdAt),
        };
      })
      .sort((a, b) => b.createdAtMs - a.createdAtMs);

    return {
      id: d.id,
      title: d.title,
      authorId: d.authorId,
      authorName: d.authorName,
      description: d.description || '',
      coverDataUrl: d.coverDataUrl || '',
      fileUrl: typeof d.fileUrl === 'string' ? d.fileUrl : '',
      sourceFormat: d.sourceFormat as BookSourceFormat | undefined,
      visibility,
      chaptersCount: Number(d.chaptersCount) || chapters.length,
      chapterTitles: Array.isArray(d.chapterTitles) ? d.chapterTitles : chapters.map((c) => c.title),
      createdAtMs: toMillis(d.createdAt),
      chapters,
      comments,
    };
  } catch (error) {
    if (error instanceof Error && error.message === 'الكتاب غير موجود.') throw error;
    handleFirestoreError(error, OperationType.GET, bookPath);
  }
}

export async function createBookWithChapters(
  author: AppUser,
  input: {
    title: string;
    description: string;
    coverDataUrl: string;
    visibility: BookVisibility;
    chapters: { title: string; paragraphs: string[] }[];
    sourceFile?: Blob | null;
    sourceFilename?: string;
    sourceFormat?: BookSourceFormat;
  }
): Promise<BookSummary> {
  const bookId = makeSafeId('book');
  const cleanTitle = input.title.trim().slice(0, 200);
  const cleanDesc = input.description.trim().slice(0, 1000);
  const cleanCover = input.coverDataUrl.slice(0, 500000);
  const cleanAuthorName = author.name.trim().slice(0, 80);

  const boundedChapters = input.chapters
    .slice(0, 500)
    .map((ch, idx) => ({
      id: makeSafeId(`ch_${idx + 1}`),
      title: (ch.title.trim() || `الفصل ${idx + 1}`).slice(0, 160),
      order: idx,
      paragraphs: ch.paragraphs
        .filter((p) => typeof p === 'string' && p.trim().length > 0)
        .slice(0, 2000)
        .map((p) => p.trim().slice(0, 15000)),
    }))
    .filter((c) => c.paragraphs.length > 0);

  if (!cleanTitle) throw new Error('يرجى كتابة اسم الكتاب.');
  if (boundedChapters.length === 0) throw new Error('لا يوجد نص مقروء داخل الكتاب.');

  const chapterTitles = boundedChapters.map((c) => c.title);

  // Attempt Firebase Storage upload for the source/converted file (graceful fallback if Storage bucket rules aren't configured)
  const uploadedFileUrl =
    input.sourceFile && input.sourceFilename
      ? await tryUploadBookFileToStorage(
          author.uid,
          bookId,
          input.sourceFile,
          input.sourceFilename
        )
      : '';

  try {
    const firstChunk = boundedChapters.slice(0, 450);
    const batch1 = writeBatch(db);

    const bookPayload: Record<string, unknown> = {
      id: bookId,
      title: cleanTitle,
      authorId: author.uid,
      authorName: cleanAuthorName,
      visibility: input.visibility,
      chaptersCount: boundedChapters.length,
      chapterTitles,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (cleanDesc) bookPayload.description = cleanDesc;
    if (cleanCover) bookPayload.coverDataUrl = cleanCover;
    if (uploadedFileUrl) bookPayload.fileUrl = uploadedFileUrl;
    if (input.sourceFormat) bookPayload.sourceFormat = input.sourceFormat;

    batch1.set(doc(db, 'books', bookId), bookPayload);

    for (const ch of firstChunk) {
      batch1.set(doc(db, 'books', bookId, 'chapters', ch.id), {
        id: ch.id,
        bookId,
        authorId: author.uid,
        visibility: input.visibility,
        order: ch.order,
        title: ch.title,
        paragraphs: ch.paragraphs,
        createdAt: serverTimestamp(),
      });
    }
    await batch1.commit();

    for (let i = 450; i < boundedChapters.length; i += 450) {
      const chunk = boundedChapters.slice(i, i + 450);
      const batchN = writeBatch(db);
      for (const ch of chunk) {
        batchN.set(doc(db, 'books', bookId, 'chapters', ch.id), {
          id: ch.id,
          bookId,
          authorId: author.uid,
          visibility: input.visibility,
          order: ch.order,
          title: ch.title,
          paragraphs: ch.paragraphs,
          createdAt: serverTimestamp(),
        });
      }
      await batchN.commit();
    }

    console.info('[Firestore] createBookWithChapters saved:', {
      bookId,
      authorId: author.uid,
      visibility: input.visibility,
      chaptersCount: boundedChapters.length,
    });

    return {
      id: bookId,
      title: cleanTitle,
      authorId: author.uid,
      authorName: cleanAuthorName,
      description: cleanDesc,
      coverDataUrl: cleanCover,
      fileUrl: uploadedFileUrl || undefined,
      sourceFormat: input.sourceFormat,
      visibility: input.visibility,
      chaptersCount: boundedChapters.length,
      chapterTitles,
      createdAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `books/${bookId}`);
  }
}

export async function updateBookPrivacy(
  bookId: string,
  authorUid: string,
  nextVisibility: BookVisibility
): Promise<void> {
  const path = `books/${bookId}`;
  try {
    const chaptersSnap = await getDocs(
      query(collection(db, 'books', bookId, 'chapters'), where('authorId', '==', authorUid))
    );
    const commentsSnap = await getDocs(
      query(
        collection(db, 'comments'),
        where('bookId', '==', bookId),
        where('authorId', '==', authorUid)
      )
    );

    const refsToUpdate = [
      ...chaptersSnap.docs.map((d) => ({ ref: d.ref })),
      ...commentsSnap.docs.map((d) => ({ ref: d.ref })),
    ];

    const firstBatch = writeBatch(db);
    firstBatch.update(doc(db, 'books', bookId), {
      visibility: nextVisibility,
      updatedAt: serverTimestamp(),
    });
    const firstSlice = refsToUpdate.slice(0, 450);
    for (const item of firstSlice) {
      firstBatch.update(item.ref, { visibility: nextVisibility });
    }
    await firstBatch.commit();

    for (let i = 450; i < refsToUpdate.length; i += 450) {
      const batchN = writeBatch(db);
      for (const item of refsToUpdate.slice(i, i + 450)) {
        batchN.update(item.ref, { visibility: nextVisibility });
      }
      await batchN.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteBookCompletely(bookId: string, authorUid: string): Promise<void> {
  const path = `books/${bookId}`;
  try {
    const chaptersSnap = await getDocs(
      query(collection(db, 'books', bookId, 'chapters'), where('authorId', '==', authorUid))
    );
    const commentsSnap = await getDocs(
      query(
        collection(db, 'comments'),
        where('bookId', '==', bookId),
        where('authorId', '==', authorUid)
      )
    );

    const allRefs = [
      ...chaptersSnap.docs.map((d) => d.ref),
      ...commentsSnap.docs.map((d) => d.ref),
      doc(db, 'books', bookId),
    ];

    for (let i = 0; i < allRefs.length; i += 450) {
      const batch = writeBatch(db);
      for (const r of allRefs.slice(i, i + 450)) {
        batch.delete(r);
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function addBookComment(
  user: AppUser,
  book: { id: string; title: string; authorId: string; visibility: BookVisibility },
  rating: number,
  text: string
): Promise<BookComment> {
  const commentId = makeSafeId('cmt');
  const cleanText = text.trim().slice(0, 2000);
  const safeRating = Math.min(5, Math.max(1, Math.round(rating)));

  if (cleanText.length < 2) {
    throw new Error('يرجى كتابة تعليق لا يقل عن حرفين.');
  }

  try {
    await setDoc(doc(db, 'comments', commentId), {
      id: commentId,
      bookId: book.id,
      bookTitle: book.title.slice(0, 200),
      authorId: book.authorId,
      visibility: book.visibility,
      readerUid: user.uid,
      readerName: user.name.slice(0, 80),
      rating: safeRating,
      text: cleanText,
      createdAt: serverTimestamp(),
    });

    return {
      id: commentId,
      bookId: book.id,
      bookTitle: book.title,
      authorId: book.authorId,
      visibility: book.visibility,
      readerUid: user.uid,
      readerName: user.name,
      rating: safeRating,
      text: cleanText,
      createdAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `comments/${commentId}`);
  }
}

export async function fetchAuthorComments(authorUid: string): Promise<BookComment[]> {
  try {
    const q = query(collection(db, 'comments'), where('authorId', '==', authorUid));
    const snap = await getDocs(q);
    return snap.docs
      .map((c) => {
        const d = c.data();
        return {
          id: d.id,
          bookId: d.bookId,
          bookTitle: d.bookTitle,
          authorId: d.authorId,
          visibility: (d.visibility === 'private' ? 'private' : 'public') as BookVisibility,
          readerUid: d.readerUid,
          readerName: d.readerName,
          rating: Number(d.rating) || 5,
          text: d.text,
          createdAtMs: toMillis(d.createdAt),
        };
      })
      .sort((a, b) => b.createdAtMs - a.createdAtMs);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'comments');
  }
}
