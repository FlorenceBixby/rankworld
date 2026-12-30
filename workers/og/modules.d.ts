declare module '*.wasm' {
  const module: WebAssembly.Module
  export default module
}
declare module 'harfbuzzjs/hbjs.js' {
  import type { HarfBuzz } from './shaper'
  export default function harfbuzz(instance: WebAssembly.Instance): HarfBuzz
}
declare module 'bidi-js' {
  export default function bidiFactory(): {
    getEmbeddingLevels(text: string, base: 'ltr' | 'rtl'): { levels: Uint8Array }
  }
}
