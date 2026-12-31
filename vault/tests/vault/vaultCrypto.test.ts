// @vitest-environment jsdom
import {constantTimeEqual, decryptJson, encryptJson, generateDataKey, hashPin, PIN_ITERATIONS, verifyPin} from '@lib/vault/vaultCrypto';

describe('vaultCrypto', () => {
  it('keeps leading zeros', async() => {
    const record = await hashPin('000123');
    expect(await verifyPin('000123', record)).toBe(true);
    expect(await verifyPin('123', record)).toBe(false);
    expect(await verifyPin('123000', record)).toBe(false);
  });

  it('uses a random 16 byte salt', async() => {
    const a = await hashPin('123456');
    const b = await hashPin('123456');
    expect(a.salt.length).toBe(16);
    expect(constantTimeEqual(a.salt, b.salt)).toBe(false);
    expect(constantTimeEqual(a.hash, b.hash)).toBe(false);
  });

  it('uses at least 200000 iterations', async() => {
    expect(PIN_ITERATIONS).toBeGreaterThanOrEqual(200000);
    expect((await hashPin('123456')).iterations).toBe(PIN_ITERATIONS);
  });

  it('encrypts and decrypts json', async() => {
    const key = generateDataKey();
    expect(key.length).toBe(32);
    const blob = await encryptJson(key, {ids: [1, 2]});
    expect(await decryptJson(key, blob)).toEqual({ids: [1, 2]});
  });

  it('does not leak plaintext', async() => {
    const blob = await encryptJson(generateDataKey(), {secret: 'hiddenChatIds'});
    expect(new TextDecoder().decode(blob)).not.toContain('hiddenChatIds');
  });

  it('rejects tampered data', async() => {
    const key = generateDataKey();
    const blob = await encryptJson(key, {a: 1});
    blob[blob.length - 1] ^= 1;
    await expect(decryptJson(key, blob)).rejects.toThrow('VAULT_CORRUPT');
  });

  it('rejects wrong key and truncated data', async() => {
    const blob = await encryptJson(generateDataKey(), {a: 1});
    await expect(decryptJson(generateDataKey(), blob)).rejects.toThrow('VAULT_CORRUPT');
    await expect(decryptJson(generateDataKey(), blob.slice(0, 5))).rejects.toThrow('VAULT_CORRUPT');
  });
});
