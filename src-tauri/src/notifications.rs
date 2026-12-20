use std::fmt::Write as _;

use tauri::{AppHandle, Manager};
use windows::core::{IInspectable, Interface, HSTRING};
use windows::Data::Xml::Dom::XmlDocument;
use windows::Foundation::{IReference, TypedEventHandler};
use windows::UI::Notifications::{
    ToastActivatedEventArgs, ToastNotification, ToastNotificationManager,
};

use crate::show_main_window;

const APP_ID: &str = "com.telemessenger.desktop";
const MAIN_WINDOW: &str = "main";

fn set_attr(element: &windows::Data::Xml::Dom::XmlElement, name: &str, value: &str) -> Result<(), String> {
    element
        .SetAttribute(&HSTRING::from(name), &HSTRING::from(value))
        .map_err(|e| e.to_string())
}

fn build_toast_xml(
    title: &str,
    body: &str,
    can_reply: bool,
    reply_placeholder: &str,
    reply_label: &str,
) -> Result<XmlDocument, String> {
    let doc = XmlDocument::new().map_err(|e| e.to_string())?;
    let toast = doc.CreateElement(&HSTRING::from("toast")).map_err(|e| e.to_string())?;
    set_attr(&toast, "launch", "open")?;
    set_attr(&toast, "activationType", "foreground")?;

    let visual = doc.CreateElement(&HSTRING::from("visual")).map_err(|e| e.to_string())?;
    let binding = doc.CreateElement(&HSTRING::from("binding")).map_err(|e| e.to_string())?;
    set_attr(&binding, "template", "ToastGeneric")?;

    let title_el = doc.CreateElement(&HSTRING::from("text")).map_err(|e| e.to_string())?;
    set_attr(&title_el, "id", "1")?;
    title_el.SetInnerText(&HSTRING::from(title)).map_err(|e| e.to_string())?;
    binding.AppendChild(&title_el).map_err(|e| e.to_string())?;

    let body_el = doc.CreateElement(&HSTRING::from("text")).map_err(|e| e.to_string())?;
    set_attr(&body_el, "id", "2")?;
    body_el.SetInnerText(&HSTRING::from(body)).map_err(|e| e.to_string())?;
    binding.AppendChild(&body_el).map_err(|e| e.to_string())?;

    visual.AppendChild(&binding).map_err(|e| e.to_string())?;
    toast.AppendChild(&visual).map_err(|e| e.to_string())?;

    if can_reply {
        let actions = doc.CreateElement(&HSTRING::from("actions")).map_err(|e| e.to_string())?;
        let input = doc.CreateElement(&HSTRING::from("input")).map_err(|e| e.to_string())?;
        set_attr(&input, "id", "reply")?;
        set_attr(&input, "type", "text")?;
        set_attr(&input, "placeHolderContent", reply_placeholder)?;
        actions.AppendChild(&input).map_err(|e| e.to_string())?;

        let action = doc.CreateElement(&HSTRING::from("action")).map_err(|e| e.to_string())?;
        set_attr(&action, "content", reply_label)?;
        set_attr(&action, "arguments", "reply")?;
        set_attr(&action, "hint-inputId", "reply")?;
        actions.AppendChild(&action).map_err(|e| e.to_string())?;
        toast.AppendChild(&actions).map_err(|e| e.to_string())?;
    }

    let audio = doc.CreateElement(&HSTRING::from("audio")).map_err(|e| e.to_string())?;
    set_attr(&audio, "silent", "true")?;
    toast.AppendChild(&audio).map_err(|e| e.to_string())?;

    doc.AppendChild(&toast).map_err(|e| e.to_string())?;
    Ok(doc)
}

fn fnv1a(bytes: &[u8]) -> u64 {
    let mut hash = 0xcbf29ce484222325u64;
    for byte in bytes {
        hash ^= u64::from(*byte);
        hash = hash.wrapping_mul(0x100000001b3);
    }
    hash
}

fn eval_activate(app: &AppHandle, script: String) {
    if let Some(window) = app.get_webview_window(MAIN_WINDOW) {
        let _ = window.eval(script);
    }
}

fn activation_script(id: i32, text: Option<&str>) -> String {
    match text {
        Some(text) => {
            let json = serde_json::to_string(text).unwrap_or_else(|_| "null".to_string());
            format!(
                "window.__teleNotifyActivate && window.__teleNotifyActivate({id}, {json});"
            )
        }
        None => format!(
            "window.__teleNotifyActivate && window.__teleNotifyActivate({id}, null);"
        ),
    }
}

#[tauri::command]
pub fn tele_notify_show(
    app: AppHandle,
    id: i32,
    title: String,
    body: String,
    tag: Option<String>,
    can_reply: bool,
    reply_placeholder: String,
    reply_label: String,
) -> Result<(), String> {
    let doc = build_toast_xml(&title, &body, can_reply, &reply_placeholder, &reply_label)?;
    let toast = ToastNotification::CreateToastNotification(&doc).map_err(|e| e.to_string())?;

    if let Some(tag) = tag.filter(|tag| !tag.is_empty()) {
        let mut hashed = String::new();
        let _ = write!(&mut hashed, "t{:x}", fnv1a(tag.as_bytes()));
        let _ = toast.SetTag(&HSTRING::from(hashed));
        let _ = toast.SetGroup(&HSTRING::from("telemessenger"));
    }

    let app_for_activation = app.clone();
    let handler = TypedEventHandler::<ToastNotification, IInspectable>::new(move |_sender, args| {
        let Some(args) = args.as_ref() else {
            return Ok(());
        };
        let Ok(args) = args.cast::<ToastActivatedEventArgs>() else {
            return Ok(());
        };

        let argument = args
            .Arguments()
            .map(|value| value.to_string())
            .unwrap_or_default();

        if argument == "reply" {
            let text = args
                .UserInput()
                .ok()
                .and_then(|input| input.Lookup(&HSTRING::from("reply")).ok())
                .and_then(|value| value.cast::<IReference<HSTRING>>().ok())
                .and_then(|reference| reference.Value().ok())
                .map(|value| value.to_string())
                .unwrap_or_default();
            if !text.trim().is_empty() {
                eval_activate(&app_for_activation, activation_script(id, Some(&text)));
            }
        } else {
            show_main_window(&app_for_activation);
            eval_activate(&app_for_activation, activation_script(id, None));
        }

        Ok(())
    });

    toast.Activated(&handler).map_err(|e| e.to_string())?;
    let notifier = ToastNotificationManager::CreateToastNotifierWithId(&HSTRING::from(APP_ID))
        .map_err(|e| e.to_string())?;
    notifier.Show(&toast).map_err(|e| e.to_string())?;
    Ok(())
}
