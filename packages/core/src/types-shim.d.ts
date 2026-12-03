declare module "piexifjs" {
  const piexif: {
    dump: (data: Record<string, unknown>) => string;
    insert: (exif: string, jpeg: string) => string;
    ImageIFD: Record<string, number>;
    ExifIFD: Record<string, number>;
  };
  export default piexif;
}

declare module "exifr" {
  const exifr: {
    parse: (
      input: string | Buffer,
      options?: Record<string, unknown>,
    ) => Promise<Record<string, unknown> | undefined>;
  };
  export default exifr;
}
