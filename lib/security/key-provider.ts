export type KeyPurpose = "KEK" | "OPAQUE_SERVER_SETUP" | "SERVER_SIGNING";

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
  getKey(purpose: KeyPurpose, keyId?: string): Promise<KeyMaterial>;
  listKeys(): Promise<KeyDescriptor[]>;
  getActiveKekId(): Promise<string>;
  wrapDek(dek: Uint8Array, context: string): Promise<WrappedKey>;
  unwrapDek(envelope: WrappedKey, context: string): Promise<Buffer>;
  healthCheck(): Promise<{ ok: true; provider: string }>;
}
