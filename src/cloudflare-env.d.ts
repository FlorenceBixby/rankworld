// Augment CloudflareEnv with our D1 binding so getRequestContext().env is typed
declare global {
  interface CloudflareEnv {
    DB: D1Database
  }
}
export {}
