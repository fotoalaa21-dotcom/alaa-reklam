import { GoogleAuthProvider, onAuthStateChanged, signInWithPopup } from 'firebase/auth';
import { auth } from '../firebase';

export interface ProjectImageEntry {
  filename: string;
  relativePath: string;
  publicUrl: string | null;
  used: boolean;
  group: string;
  groupLabelAr: string;
  groupLabelTr: string;
  sizeBytes: number;
  mimeType: string;
  canSafeDelete: boolean;
}

export interface ProjectImagesSummary {
  total: number;
  usedCount: number;
  unusedCount: number;
  totalBytes: number;
  usedBytes: number;
  unusedBytes: number;
}

export interface DriveUploadResult {
  fileId: string;
  webViewLink: string;
  skippedExisting?: boolean;
}

// Keep Google Workspace OAuth access token strictly in memory (never localStorage/sessionStorage).
let cachedDriveAccessToken: string | null = null;
let cachedDriveTokenExpiresAt = 0;
let cachedDriveAccountEmail: string | null = null;
let authListenerBound = false;

function ensureAuthSignOutListener() {
  if (authListenerBound || typeof window === 'undefined') return;
  authListenerBound = true;
  try {
    onAuthStateChanged(auth, (user) => {
      if (!user) {
        clearGoogleDriveSessionToken();
      }
    });
  } catch {
    // non-fatal
  }
}

export function clearGoogleDriveSessionToken() {
  cachedDriveAccessToken = null;
  cachedDriveTokenExpiresAt = 0;
  cachedDriveAccountEmail = null;
}

export function getActiveGoogleDriveSession(): { token: string; email: string | null } | null {
  ensureAuthSignOutListener();
  if (!cachedDriveAccessToken) return null;
  if (Date.now() >= cachedDriveTokenExpiresAt) {
    clearGoogleDriveSessionToken();
    return null;
  }
  return {
    token: cachedDriveAccessToken,
    email: cachedDriveAccountEmail,
  };
}

/**
 * Client-side Google Workspace OAuth via Firebase Auth popup.
 * Requests all configured Google Workspace scopes so existing Sheets + Drive permissions stay unified.
 */
export async function signInForGoogleDriveArchive(loginHint?: string | null): Promise<{ token: string; email: string | null }> {
  ensureAuthSignOutListener();

  const provider = new GoogleAuthProvider();
  provider.addScope('https://www.googleapis.com/auth/spreadsheets');
  provider.addScope('https://www.googleapis.com/auth/drive.file');
  provider.addScope('https://www.googleapis.com/auth/drive');
  const params: Record<string, string> = {};
  if (loginHint && loginHint.includes('@')) {
    params.login_hint = loginHint.trim();
  } else {
    params.prompt = 'select_account';
  }
  provider.setCustomParameters(params);

  const result = await signInWithPopup(auth, provider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  const accessToken = credential?.accessToken;

  if (!accessToken) {
    throw new Error('لم يتم الحصول على رمز صلاحية Google Drive. يرجى الموافقة على صلاحية Drive وإعادة المحاولة.');
  }

  cachedDriveAccessToken = accessToken;
  // Standard Google OAuth access tokens expire after 1 hour; refresh proactively at 50 minutes.
  cachedDriveTokenExpiresAt = Date.now() + 50 * 60 * 1000;
  cachedDriveAccountEmail = result.user?.email || null;

  return {
    token: accessToken,
    email: cachedDriveAccountEmail,
  };
}

function escapeDriveQueryValue(val: string): string {
  return val.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

/**
 * Finds an existing folder by exact name inside parentId (or Drive root), or creates it if missing.
 */
export async function findOrCreateDriveFolder(
  accessToken: string,
  folderName: string,
  parentId?: string
): Promise<string> {
  const safeName = escapeDriveQueryValue(folderName);
  const parentClause = parentId ? ` and '${escapeDriveQueryValue(parentId)}' in parents` : '';
  const query = `name = '${safeName}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false${parentClause}`;

  const searchUrl = new URL('https://www.googleapis.com/drive/v3/files');
  searchUrl.searchParams.set('q', query);
  searchUrl.searchParams.set('fields', 'files(id, name)');
  searchUrl.searchParams.set('pageSize', '5');

  const searchRes = await fetch(searchUrl.toString(), {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (searchRes.status === 401) {
    clearGoogleDriveSessionToken();
    throw new Error('انتهت جلسة Google Drive. يرجى الضغط على "تسجيل الدخول عبر Google" مجدداً.');
  }

  if (searchRes.ok) {
    const searchData = await searchRes.json();
    if (Array.isArray(searchData.files) && searchData.files.length > 0 && searchData.files[0]?.id) {
      return searchData.files[0].id as string;
    }
  }

  const metadata: Record<string, any> = {
    name: folderName,
    mimeType: 'application/vnd.google-apps.folder',
  };
  if (parentId) {
    metadata.parents = [parentId];
  }

  const createRes = await fetch('https://www.googleapis.com/drive/v3/files?fields=id,name', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(metadata),
  });

  if (!createRes.ok) {
    const errText = await createRes.text().catch(() => '');
    throw new Error(`تعذر إنشاء المجلد "${folderName}" في Google Drive (${createRes.status}): ${errText.slice(0, 140)}`);
  }

  const created = await createRes.json();
  return created.id as string;
}

/**
 * Checks if a file with exact name already exists in a Drive folder to avoid duplicate uploads on resume.
 */
export async function findExistingFileInFolder(
  accessToken: string,
  filename: string,
  folderId: string
): Promise<DriveUploadResult | null> {
  const safeName = escapeDriveQueryValue(filename);
  const query = `name = '${safeName}' and '${escapeDriveQueryValue(folderId)}' in parents and trashed = false`;
  const url = new URL('https://www.googleapis.com/drive/v3/files');
  url.searchParams.set('q', query);
  url.searchParams.set('fields', 'files(id, webViewLink)');
  url.searchParams.set('pageSize', '1');

  const res = await fetch(url.toString(), {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });
  if (!res.ok) return null;
  const data = await res.json();
  const hit = Array.isArray(data.files) ? data.files[0] : null;
  if (!hit?.id) return null;
  return {
    fileId: hit.id,
    webViewLink: hit.webViewLink || `https://drive.google.com/file/d/${hit.id}/view`,
    skippedExisting: true,
  };
}

/**
 * Lists all direct child files & folders inside a Drive folder (handling pagination).
 */
async function listDriveFolderChildren(
  accessToken: string,
  folderId: string
): Promise<Array<{ id: string; name: string; mimeType: string; webViewLink?: string }>> {
  const results: Array<{ id: string; name: string; mimeType: string; webViewLink?: string }> = [];
  let pageToken: string | undefined = undefined;

  do {
    const url = new URL('https://www.googleapis.com/drive/v3/files');
    url.searchParams.set('q', `'${escapeDriveQueryValue(folderId)}' in parents and trashed = false`);
    url.searchParams.set('fields', 'nextPageToken, files(id, name, mimeType, webViewLink)');
    url.searchParams.set('pageSize', '500');
    if (pageToken) {
      url.searchParams.set('pageToken', pageToken);
    }
    const res = await fetch(url.toString(), {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (res.status === 401) {
      clearGoogleDriveSessionToken();
      throw new Error('انتهت جلسة Google Drive. يرجى الضغط على "تسجيل الدخول عبر Google" مجدداً.');
    }
    if (!res.ok) break;
    const data = await res.json();
    if (Array.isArray(data.files)) {
      results.push(...data.files);
    }
    pageToken = data.nextPageToken || undefined;
  } while (pageToken);

  return results;
}

/**
 * Scans the existing `Alaa_Reklam_Project_Images` archive on Google Drive (01_Used_In_Project/* and 02_Unused_In_Project)
 * and returns a map of `{ filename -> webViewLink }` plus the root folder URL so previously uploaded files are recognized
 * immediately without re-uploading or duplicating them.
 */
export async function scanExistingDriveArchive(
  accessToken: string,
  rootFolderName = 'Alaa_Reklam_Project_Images'
): Promise<{
  rootFolderUrl: string | null;
  filesByName: Record<string, string>;
  scannedCount: number;
}> {
  const safeName = escapeDriveQueryValue(rootFolderName);
  const searchUrl = new URL('https://www.googleapis.com/drive/v3/files');
  searchUrl.searchParams.set(
    'q',
    `name = '${safeName}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`
  );
  searchUrl.searchParams.set('fields', 'files(id, name)');
  searchUrl.searchParams.set('pageSize', '5');

  const rootRes = await fetch(searchUrl.toString(), {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (rootRes.status === 401) {
    clearGoogleDriveSessionToken();
    throw new Error('انتهت جلسة Google Drive. يرجى الضغط على "تسجيل الدخول عبر Google" مجدداً.');
  }
  if (!rootRes.ok) {
    return { rootFolderUrl: null, filesByName: {}, scannedCount: 0 };
  }

  const rootData = await rootRes.json();
  const rootId: string | undefined = rootData?.files?.[0]?.id;
  if (!rootId) {
    return { rootFolderUrl: null, filesByName: {}, scannedCount: 0 };
  }

  const filesByName: Record<string, string> = {};
  const folderQueue: string[] = [rootId];
  const visitedFolders = new Set<string>([rootId]);
  let scannedCount = 0;

  while (folderQueue.length > 0) {
    const currentId = folderQueue.shift()!;
    const children = await listDriveFolderChildren(accessToken, currentId);
    for (const child of children) {
      if (child.mimeType === 'application/vnd.google-apps.folder') {
        if (!visitedFolders.has(child.id)) {
          visitedFolders.add(child.id);
          folderQueue.push(child.id);
        }
      } else if (child.name && child.id) {
        filesByName[child.name] = child.webViewLink || `https://drive.google.com/file/d/${child.id}/view`;
        scannedCount += 1;
      }
    }
  }

  return {
    rootFolderUrl: `https://drive.google.com/drive/folders/${rootId}`,
    filesByName,
    scannedCount,
  };
}

/**
 * Uploads a Blob (image or CSV report) directly to a Google Drive folder using multipart upload,
 * preserving the exact original filename.
 */
export async function uploadBlobToDriveFolder(
  accessToken: string,
  blob: Blob,
  filename: string,
  mimeType: string,
  folderId: string,
  options: { skipIfExists?: boolean; description?: string } = {}
): Promise<DriveUploadResult> {
  if (options.skipIfExists) {
    const existing = await findExistingFileInFolder(accessToken, filename, folderId);
    if (existing) {
      return existing;
    }
  }

  const metadata: Record<string, any> = {
    name: filename,
    parents: [folderId],
    mimeType,
  };
  if (options.description) {
    metadata.description = options.description;
  }

  const form = new FormData();
  form.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }));
  form.append('file', blob, filename);

  const res = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
      body: form,
    }
  );

  if (res.status === 401) {
    clearGoogleDriveSessionToken();
    throw new Error('انتهت جلسة Google Drive. يرجى تسجيل الدخول عبر Google مرة أخرى لإكمال الرفع.');
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`فشل رفع "${filename}" إلى Google Drive (${res.status}): ${errText.slice(0, 140)}`);
  }

  const data = await res.json();
  return {
    fileId: data.id,
    webViewLink: data.webViewLink || `https://drive.google.com/file/d/${data.id}/view`,
  };
}

function escapeCsvCell(val: string | number): string {
  const str = String(val ?? '');
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Builds a UTF-8 BOM CSV inventory sheet (opens cleanly in Excel & Google Sheets with Arabic support)
 * listing every uploaded image's exact filename, status (مستخدمة / غير مستخدمة), where used, product link, image link, and prompt.
 */
export function buildImagesInventoryCsvBlob(
  images: ProjectImageEntry[],
  driveLinksByPath: Record<string, string>,
  cloudinaryLinksByPath: Record<string, string>,
  extraMetaByPath?: Record<
    string,
    {
      whereUsed?: string;
      productId?: string | null;
      productName?: string | null;
      productUrl?: string | null;
      imageDirectUrl?: string;
      prompt?: string;
    }
  >
): Blob {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const header = [
    'اسم الملف (Filename)',
    'الحالة في المشروع (Status)',
    'مكان الصورة في الموقع (Where Used)',
    'كود المنتج (Product ID)',
    'اسم المنتج (Product Name)',
    'رابط المنتج (Product URL)',
    'رابط الصورة المباشر (Image Link)',
    'رابط Cloudinary',
    'رابط Google Drive',
    'البرومبت الخاص بالصورة (Image Prompt)',
    'الحجم بعد الضغط (KB)',
    'المسار الأصلي (Relative Path)',
  ];

  const rows = images.map((img) => {
    const meta = extraMetaByPath?.[img.relativePath];
    const fullProductUrl = meta?.productUrl
      ? meta.productUrl.startsWith('http')
        ? meta.productUrl
        : `${origin}${meta.productUrl}`
      : '';
    const rawImgUrl =
      cloudinaryLinksByPath[img.relativePath] ||
      meta?.imageDirectUrl ||
      (img.publicUrl ? `${origin}${img.publicUrl}` : '');

    return [
      img.filename,
      img.used ? 'مستخدمة في الموقع (USED)' : 'غير مستخدمة - أرشيف (UNUSED)',
      meta?.whereUsed || img.groupLabelAr,
      meta?.productId || '',
      meta?.productName || '',
      fullProductUrl,
      rawImgUrl,
      cloudinaryLinksByPath[img.relativePath] || '',
      driveLinksByPath[img.relativePath] || '',
      meta?.prompt || '',
      (img.sizeBytes / 1024).toFixed(1),
      img.relativePath,
    ]
      .map(escapeCsvCell)
      .join(',');
  });

  const csvContent = '\uFEFF' + [header.map(escapeCsvCell).join(','), ...rows].join('\r\n');
  return new Blob([csvContent], { type: 'text/csv;charset=utf-8' });
}
