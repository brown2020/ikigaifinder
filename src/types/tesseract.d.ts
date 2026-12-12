declare module "tesseract.js-core/tesseract-core-simd-lstm.wasm.js" {
  interface TessApi {
    Init(path: string, language: string, engine: number): number;
    SetPageSegMode(mode: number): void;
    SetImageFile(): number;
    GetUTF8Text(): string;
    End(): void;
  }
  export default function createCore(options: { TesseractProgress: () => void }): Promise<{
    FS: { writeFile(path: string, bytes: Uint8Array): void };
    TessBaseAPI: new () => TessApi;
    destroy(api: TessApi): void;
  }>;
}
