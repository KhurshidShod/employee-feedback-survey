export function blobAuth(request) {
  const storeId = process.env.BLOB_STORE_ID;
  const oidcToken = request.headers.get('x-vercel-oidc-token');
  return storeId && oidcToken ? { storeId, oidcToken } : {};
}

// Log a stable reason and configuration flags without exposing credentials or survey data.
export function logWorkbookFailure(operation, request, error) {
  const message = error instanceof Error ? error.message : '';
  const blobStatus = /^.*Failed to fetch blob: (\d{3})\b/i.exec(message)?.[1];
  let reason = 'unexpected';
  if (/no blob credentials|oidc token.*missing/i.test(message)) reason = 'missing-blob-auth';
  else if (blobStatus) reason = 'blob-http-' + blobStatus;
  else if (/access.*(private|public)|(private|public).*access/i.test(message)) reason = 'blob-access-mode';
  else if (/not authorized|not permitted|unauthorized|forbidden|access denied/i.test(message)) reason = 'blob-permission-denied';
  else if (/workbook read failed/i.test(message)) reason = 'missing-workbook-version';
  else if (/workbook is busy/i.test(message)) reason = 'concurrent-write-conflicts';
  else if (error instanceof TypeError && /fetch failed/i.test(message)) reason = 'blob-network';
  console.error('Survey workbook operation failed', {
    operation,
    reason,
    hasStoreId: Boolean(process.env.BLOB_STORE_ID),
    hasRequestOidc: Boolean(request.headers.get('x-vercel-oidc-token')),
    hasEnvOidc: Boolean(process.env.VERCEL_OIDC_TOKEN),
    hasReadWriteToken: Boolean(process.env.BLOB_READ_WRITE_TOKEN),
  });
}
