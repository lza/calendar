-- Add a distinct protected-key purpose for the fixed Ristretto255 dummy credential record.
ALTER TYPE "AuthKeyPurpose" ADD VALUE 'OPAQUE_DUMMY_RECORD';
