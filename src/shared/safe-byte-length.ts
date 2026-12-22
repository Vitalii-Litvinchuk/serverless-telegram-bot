const SHARED_ENCODER = new TextEncoder();

export function safeByteLength(value: string | null | undefined): number {
  if (value == null || typeof value !== 'string') return 0;
  return SHARED_ENCODER.encode(value).byteLength;
}
