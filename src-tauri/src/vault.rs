//! Wraps the vault's data key with Windows DPAPI: only the same Windows user on the same machine can unwrap it.
use windows::Win32::Foundation::{LocalFree, HLOCAL};
use windows::Win32::Security::Cryptography::{
    CryptProtectData, CryptUnprotectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB,
};

const ENTROPY: &[u8] = b"tele-messenger-vault-v1";

fn blob(data: &[u8]) -> CRYPT_INTEGER_BLOB {
    CRYPT_INTEGER_BLOB {
        cbData: data.len() as u32,
        pbData: data.as_ptr() as *mut u8,
    }
}

fn take(out: CRYPT_INTEGER_BLOB) -> Vec<u8> {
    unsafe {
        let bytes = std::slice::from_raw_parts(out.pbData, out.cbData as usize).to_vec();
        let _ = LocalFree(Some(HLOCAL(out.pbData as *mut _)));
        bytes
    }
}

pub fn protect(data: &[u8]) -> Result<Vec<u8>, String> {
    let input = blob(data);
    let entropy = blob(ENTROPY);
    let mut out = CRYPT_INTEGER_BLOB::default();
    unsafe {
        CryptProtectData(&input, None, Some(&entropy), None, None, CRYPTPROTECT_UI_FORBIDDEN, &mut out)
            .map_err(|e| e.to_string())?;
    }
    Ok(take(out))
}

pub fn unprotect(data: &[u8]) -> Result<Vec<u8>, String> {
    let input = blob(data);
    let entropy = blob(ENTROPY);
    let mut out = CRYPT_INTEGER_BLOB::default();
    unsafe {
        CryptUnprotectData(&input, None, Some(&entropy), None, None, CRYPTPROTECT_UI_FORBIDDEN, &mut out)
            .map_err(|e| e.to_string())?;
    }
    Ok(take(out))
}

#[tauri::command]
pub fn vault_wrap_key(key: Vec<u8>) -> Result<Vec<u8>, String> {
    protect(&key)
}

#[tauri::command]
pub fn vault_unwrap_key(blob: Vec<u8>) -> Result<Vec<u8>, String> {
    unprotect(&blob)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn round_trips_and_hides_the_key() {
        let key: Vec<u8> = (0..32).collect();
        let wrapped = protect(&key).unwrap();
        assert_ne!(wrapped, key);
        assert!(!wrapped.windows(key.len()).any(|w| w == key.as_slice()));
        assert_eq!(unprotect(&wrapped).unwrap(), key);
    }

    #[test]
    fn rejects_garbage() {
        assert!(unprotect(&[1, 2, 3, 4, 5, 6, 7, 8]).is_err());
        assert!(unprotect(&[]).is_err());
    }
}
