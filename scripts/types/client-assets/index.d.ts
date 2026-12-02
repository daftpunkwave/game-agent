/**
 * Responsibilities: Declare the image modules that Client packages import from `src/client/assets/`, so Client-face
 * programs type-check before a browser bundler replaces each import with the asset URL.
 * Contracts: The default export of an `.svg`, `.png`, `.webp`, `.jpg`, or `.jpeg` import is a URL string.
 * Constraints: Loaded only by the Client face through `tsconfig.base.client.json`.
 */
declare module '*.svg' {
  const url: string
  export default url
}

declare module '*.png' {
  const url: string
  export default url
}

declare module '*.webp' {
  const url: string
  export default url
}

declare module '*.jpg' {
  const url: string
  export default url
}

declare module '*.jpeg' {
  const url: string
  export default url
}
