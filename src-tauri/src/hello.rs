//! Windows Hello (face, fingerprint or the Windows PIN) as a way to confirm that the person at the keyboard is the Windows user.
use windows::core::{factory, HSTRING};
use windows_future::IAsyncOperation;
use windows::Security::Credentials::UI::{
    UserConsentVerificationResult, UserConsentVerifier, UserConsentVerifierAvailability,
};
use windows::Win32::Foundation::HWND;
use windows::Win32::System::WinRT::IUserConsentVerifierInterop;

// Both wait for Windows on a thread of their own: the dialog stays open as long as the person takes, and an async
// worker blocked that long would stall every other command.
#[tauri::command]
pub async fn hello_available() -> bool {
    tauri::async_runtime::spawn_blocking(|| {
        UserConsentVerifier::CheckAvailabilityAsync()
            .and_then(|op| op.join())
            .map(|a| a == UserConsentVerifierAvailability::Available)
            .unwrap_or(false)
    })
    .await
    .unwrap_or(false)
}

// True only when the person confirmed; a cancel, a failure or a missing Hello all answer false.
#[tauri::command]
pub async fn hello_verify(window: tauri::WebviewWindow, message: String) -> Result<bool, String> {
    let hwnd = window.hwnd().map_err(|e| e.to_string())?.0 as isize;
    tauri::async_runtime::spawn_blocking(move || {
        let interop = factory::<UserConsentVerifier, IUserConsentVerifierInterop>().map_err(|e| e.to_string())?;
        let op: IAsyncOperation<UserConsentVerificationResult> = unsafe {
            interop.RequestVerificationForWindowAsync(HWND(hwnd as *mut _), &HSTRING::from(message))
        }
        .map_err(|e| e.to_string())?;
        let result = op.join().map_err(|e| e.to_string())?;
        Ok(result == UserConsentVerificationResult::Verified)
    })
    .await
    .map_err(|e| e.to_string())?
}
