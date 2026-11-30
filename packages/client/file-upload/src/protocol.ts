/** Authenticated raw-byte route owned by the file-upload service. */
export const FILE_UPLOAD_PATH = '/api/session/uploadFileBinary'

/**
 * Browser-relative form of {@link FILE_UPLOAD_PATH}. Browser code resolves routes against the served document's
 * `<base href="./">`, so the web app keeps working behind a reverse proxy that mounts it under a path prefix; server
 * route keys stay absolute.
 */
export const FILE_UPLOAD_ROUTE = FILE_UPLOAD_PATH.slice(1)
