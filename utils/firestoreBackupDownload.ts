import { authFetch } from './authFetch';

export interface FirestoreBackupDownloadResult {
  filename: string;
  documentsCount: number;
  collectionsCount: number;
  subcollectionsCount: number;
  readsCount: number;
  redactedFieldsCount: number;
  sizeBytes: number;
}

/**
 * Triggers a read-only Super Admin Firestore JSON backup (with subcollections,
 * excluding all passwords, tokens, and secret keys) via the protected server route.
 */
export async function downloadSuperAdminFirestoreBackup(): Promise<FirestoreBackupDownloadResult> {
  const response = await authFetch('/api/admin/firestore-backup', {
    method: 'GET',
    headers: {
      Accept: 'application/json',
    },
  });

  if (!response.ok) {
    let errorMessage = `HTTP ${response.status}`;
    try {
      const errJson = await response.json();
      if (errJson?.error) {
        errorMessage = String(errJson.error);
      }
    } catch {
      // Fallback to status code message
    }
    throw new Error(errorMessage);
  }

  const blob = await response.blob();

  const disposition = response.headers.get('Content-Disposition') || '';
  const match = disposition.match(/filename="?([^";\n]+)"?/i);
  const fallbackDate = new Date().toISOString().slice(0, 16).replace('T', '_').replace(':', '-');
  const filename = match?.[1] || `alaa-firestore-backup-${fallbackDate}.json`;

  const documentsCount = Number(response.headers.get('X-Backup-Documents') || 0);
  const collectionsCount = Number(response.headers.get('X-Backup-Collections') || 0);
  const subcollectionsCount = Number(response.headers.get('X-Backup-Subcollections') || 0);
  const readsCount = Number(response.headers.get('X-Backup-Reads') || 0);
  const redactedFieldsCount = Number(response.headers.get('X-Backup-Redacted-Fields') || 0);

  const objectUrl = URL.createObjectURL(blob);
  try {
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = filename;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  } finally {
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
  }

  return {
    filename,
    documentsCount,
    collectionsCount,
    subcollectionsCount,
    readsCount,
    redactedFieldsCount,
    sizeBytes: blob.size,
  };
}
