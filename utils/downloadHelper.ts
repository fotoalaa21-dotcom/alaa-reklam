/**
 * Robust Cross-Browser & IFrame-Resilient File Downloader
 * Supports Blobs, Strings, CSVs, and Binary Excel (.xlsx) files
 */
export const downloadFile = (
  content: Blob | string | ArrayBuffer,
  filename: string,
  mimeType: string = 'application/octet-stream'
): boolean => {
  try {
    let blob: Blob;
    if (content instanceof Blob) {
      blob = content;
    } else if (content instanceof ArrayBuffer) {
      blob = new Blob([content], { type: mimeType });
    } else {
      // String content (e.g. CSV, JSON, TXT) with UTF-8 BOM
      blob = new Blob(['\ufeff' + content], { type: `${mimeType};charset=utf-8;` });
    }

    // Check for navigator.msSaveOrOpenBlob (Legacy Edge / IE)
    if (typeof (window.navigator as any).msSaveBlob === 'function') {
      (window.navigator as any).msSaveBlob(blob, filename);
      return true;
    }

    // Standard Object URL approach (DO NOT use target="_blank" as it breaks download in restricted iframe sandboxes)
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.style.display = 'none';
    link.style.position = 'fixed';
    link.style.opacity = '0';

    document.body.appendChild(link);
    link.click();

    setTimeout(() => {
      try {
        if (link.parentNode) {
          link.parentNode.removeChild(link);
        }
        window.URL.revokeObjectURL(url);
      } catch (_) {}
    }, 10000);

    return true;
  } catch (err) {
    console.error('downloadFile standard method failed, attempting fallback...', err);

    // Fallback using FileReader Data URL
    try {
      if (content instanceof Blob) {
        const reader = new FileReader();
        reader.onload = () => {
          const dataUrl = reader.result as string;
          const link = document.createElement('a');
          link.href = dataUrl;
          link.download = filename;
          document.body.appendChild(link);
          link.click();
          setTimeout(() => link.remove(), 1000);
        };
        reader.readAsDataURL(content);
        return true;
      } else if (typeof content === 'string') {
        const encodedUri = encodeURI(`data:${mimeType};charset=utf-8,\ufeff${content}`);
        const link = document.createElement('a');
        link.setAttribute('href', encodedUri);
        link.setAttribute('download', filename);
        document.body.appendChild(link);
        link.click();
        setTimeout(() => link.remove(), 1000);
        return true;
      }
    } catch (fallbackErr) {
      console.error('downloadFile fallback failed:', fallbackErr);
    }
    return false;
  }
};
