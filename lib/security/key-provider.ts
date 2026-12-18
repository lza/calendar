export type KeyPurpose = "KEK" | "OPAQUE_SERVER_SETUP" | "OPAQUE_DUMMY_RECORD" | "SERVER_SIGNING";

export type KeyMaterial = {
  keyId: string;
  purpose: KeyPurpose;
  algorithm: string;
  material: Buffer;
};

export type KeyDescriptor = Pick<KeyMaterial, "keyId" | "purpose" | "algorithm">;

export type WrappedKey = {
  version: 1;
  algorithm: "A256GCM";
  keyId: string;
  nonce: string;
  ciphertext: string;
  tag: string;
};

export interface KeyProvider {
  /**
   * Returns caller-owned key material. Callers must zeroize material buffers
   * with fill(0) as soon as the operation is complete. This is best-effort:
   * JavaScript runtimes may retain internal copies that cannot be reliably erased.
   */
  getKey(purpose: KeyPurpose, keyId?: string): Promise<KeyMaterial>;
  listKeys(): Promise<KeyDescriptor[]>;
  getActiveKekId(): Promise<string>;
  wrapDek(dek: Uint8Array, context: string): Promise<WrappedKey>;
  /**
   * Returns caller-owned plaintext DEK bytes. Callers must zeroize the returned
   * Buffer with fill(0) as soon as the DEK is no longer needed.
   */
  unwrapDek(envelope: WrappedKey, context: string): Promise<Buffer>;
  healthCheck(): Promise<{ ok: true; provider: string }>;
}
