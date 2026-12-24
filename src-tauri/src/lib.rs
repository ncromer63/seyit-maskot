use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::webview::PageLoadEvent;
use tauri::{AppHandle, Emitter, Manager, WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_autostart::MacosLauncher;
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};

/// Windows açılışında kayda eklenen argüman: bununla yalnız maskot açılır, panel açılmaz.
const AUTOSTART_ARG: &str = "--autostart";

/// WebView2 tarayıcı argümanları. Aynı kullanıcı verisi klasörünü paylaşan tüm pencerelerde
/// BİREBİR aynı olmalıdır (WebView2 ortam kuralı); bu yüzden iki pencere de buradan okur.
/// Tauri varsayılanı (`--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection`) korunur.
#[cfg(windows)]
const BROWSER_ARGS: &str = "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection \
--disable-gpu --disable-gpu-compositing --in-process-gpu --enable-features=NetworkServiceInProcess2 \
--renderer-process-limit=1 --disable-extensions --no-first-run \
--disable-background-networking --disable-component-update --js-flags=--max-old-space-size=32";

/// Boşta WebView2 bellek hedefini düşük seviyeye çeker (ICoreWebView2_19).
#[cfg(windows)]
fn set_low_memory(webview: &tauri::Webview) {
    let _ = webview.with_webview(|wv| unsafe {
        use webview2_com::Microsoft::Web::WebView2::Win32::{
            ICoreWebView2_19, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW,
        };
        use windows::core::Interface;
        if let Ok(core) = wv.controller().CoreWebView2() {
            if let Ok(c19) = core.cast::<ICoreWebView2_19>() {
                let _ = c19.SetMemoryUsageTargetLevel(COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW);
            }
        }
    });
}

/// İmleç pencere kenarına (fiziksel px) 150 mantıksal px'ten uzaksa 200 ms, yakınsa 80 ms bekler.
fn far_delay(x: f64, y: f64, w: f64, h: f64, scale: f64) -> u64 {
    let dx = if x < 0.0 { -x } else if x >= w { x - w } else { 0.0 };
    let dy = if y < 0.0 { -y } else if y >= h { y - h } else { 0.0 };
    if dx.max(dy) / scale.max(0.1) > 150.0 { 200 } else { 80 }
}

#[cfg(test)]
mod tests {
    use super::{
        backup_stamp_from_name, backups_to_prune, far_delay, merge_backup_list, parse_backup_id,
        BackupSource,
    };

    #[test]
    fn polls_slower_when_cursor_is_far() {
        assert_eq!(far_delay(-10.0, 50.0, 100.0, 100.0, 1.0), 80);
        assert_eq!(far_delay(400.0, 50.0, 100.0, 100.0, 1.0), 200);
        assert_eq!(far_delay(300.0, 50.0, 100.0, 100.0, 2.0), 80); // 200 fiziksel = 100 mantıksal
    }

    #[test]
    fn filters_backup_filenames() {
        assert_eq!(backup_stamp_from_name("Seyit-yedek-20261222.json"), Some("20261222"));
        assert_eq!(backup_stamp_from_name("Seyit-yedek-20261222.json.tmp"), None);
        assert_eq!(backup_stamp_from_name("Seyit-yedek-2026122.json"), None);
        assert_eq!(backup_stamp_from_name("Seyit-yedek-202612220.json"), None);
        assert_eq!(backup_stamp_from_name("Seyit-yedek-abcdefgh.json"), None);
        assert_eq!(backup_stamp_from_name("baska-20261222.json"), None);
        assert_eq!(backup_stamp_from_name("../Seyit-yedek-20261222.json"), None);
    }

    #[test]
    fn prunes_only_oldest_valid_backups_beyond_limit() {
        let names = [
            "Seyit-yedek-20261203.json",
            "Seyit-yedek-20261201.json",
            "notlar.txt",
            "Seyit-yedek-20261205.json",
            "Seyit-yedek-20261202.json",
            "Seyit-yedek-20261204.json",
            "Seyit-yedek-20261206.json.tmp",
        ];
        assert_eq!(
            backups_to_prune(names, 3),
            vec!["Seyit-yedek-20261201.json", "Seyit-yedek-20261202.json"]
        );
        assert!(backups_to_prune(names, 5).is_empty());
        assert!(backups_to_prune(names, 14).is_empty());
    }

    #[test]
    fn merges_backup_list_newest_first() {
        let manual = ["Seyit-yedek-20261210.json", "Seyit-yedek-20261222.json", "junk.json"];
        let auto = ["Seyit-yedek-20261220.json", "Seyit-yedek-20261222.json", "Seyit-yedek-20261221.json.tmp"];
        assert_eq!(
            merge_backup_list(manual, auto),
            vec!["elle:20261222", "oto:20261222", "oto:20261220", "elle:20261210"]
        );
    }

    #[test]
    fn rejects_invalid_or_traversal_backup_ids() {
        assert_eq!(parse_backup_id("elle:20261222"), Some((BackupSource::Manual, "20261222")));
        assert_eq!(parse_backup_id("oto:20261201"), Some((BackupSource::Auto, "20261201")));
        assert_eq!(parse_backup_id("elle:../20261222"), None);
        assert_eq!(parse_backup_id("oto:2026122"), None);
        assert_eq!(parse_backup_id("diger:20261222"), None);
        assert_eq!(parse_backup_id("20261222"), None);
    }
}

/// Saydam alanda tıklama geçirgenliği için: imleç maskot penceresinin içindeyken ~40 ms'de bir
/// pencereye göre (mantıksal px) konumu bildirir; dışındayken seyrek yoklar ve çıkışta bir kez `cursor-leave` yollar.
fn spawn_cursor_watch(app: AppHandle) {
    std::thread::spawn(move || {
        let mut inside = false;
        let mut last: Option<(i32, i32)> = None;
        loop {
            // Uyarlanabilir yoklama: gizliyken 500 ms, imleç uzaktayken 200 ms, yakında 80 ms, içeride 40 ms.
            let mut delay = 500;
            if let Some(w) = app.get_webview_window("mascot") {
                if w.is_visible().unwrap_or(false) {
                    delay = 80;
                    if let (Ok(c), Ok(p), Ok(s), Ok(sf)) =
                        (app.cursor_position(), w.inner_position(), w.inner_size(), w.scale_factor())
                    {
                        let x = c.x - p.x as f64;
                        let y = c.y - p.y as f64;
                        if x >= 0.0 && y >= 0.0 && x < s.width as f64 && y < s.height as f64 {
                            delay = 40;
                            inside = true;
                            let pt = ((x / sf).round() as i32, (y / sf).round() as i32);
                            if last != Some(pt) {
                                last = Some(pt);
                                let _ = app.emit_to("mascot", "cursor-pos", pt);
                            }
                        } else {
                            if inside {
                                inside = false;
                                last = None;
                                let _ = app.emit_to("mascot", "cursor-leave", ());
                            }
                            delay = far_delay(x, y, s.width as f64, s.height as f64, sf);
                        }
                    }
                }
            }
            std::thread::sleep(std::time::Duration::from_millis(delay));
        }
    });
}

fn build_mascot(app: &AppHandle) -> tauri::Result<()> {
    let b = WebviewWindowBuilder::new(app, "mascot", WebviewUrl::App("index.html".into()))
        .title("Seyit")
        .inner_size(170.0, 190.0)
        .resizable(false)
        .maximizable(false)
        .minimizable(false)
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .visible(false)
        .focused(false);
    #[cfg(windows)]
    let b = b.additional_browser_args(BROWSER_ARGS);
    b.build()?;
    Ok(())
}

/// Panel yalnız ihtiyaç olunca oluşturulur; kapatılınca yok edilir (bellek için).
/// `tab`: "today" | "tasks" | "settings" | "quick" (vazife ekleme formu odakta).
fn open_panel(app: &AppHandle, tab: Option<String>) {
    let app = app.clone();
    // Pencere oluşturma, olay işleyicilerinde kilitlenmesin diye ayrı iş parçacığında yapılır.
    std::thread::spawn(move || {
        if let Some(w) = app.get_webview_window("panel") {
            let _ = w.show();
            let _ = w.unminimize();
            let _ = w.set_focus();
            if let Some(t) = tab {
                let _ = app.emit_to("panel", "goto-tab", t);
            }
            return;
        }
        let url = match tab {
            Some(t) => format!("panel.html?tab={t}"),
            None => "panel.html".to_string(),
        };
        let b = WebviewWindowBuilder::new(&app, "panel", WebviewUrl::App(url.into()))
            .title("Seyit")
            .inner_size(480.0, 700.0)
            .min_inner_size(340.0, 420.0)
            .resizable(true)
            .maximizable(true)
            .center();
        #[cfg(windows)]
        let b = b.additional_browser_args(BROWSER_ARGS);
        if let Ok(w) = b.build() {
            let _ = w.set_focus();
        }
    });
}

fn toggle_mascot(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("mascot") {
        if w.is_visible().unwrap_or(false) {
            let _ = w.hide();
        } else {
            let _ = w.show();
            let _ = w.set_always_on_top(true);
        }
    }
}

#[tauri::command]
fn quit(app: AppHandle) {
    app.exit(0);
}

#[tauri::command]
fn show_panel(app: AppHandle, tab: Option<String>) {
    open_panel(&app, tab);
}

/// Ayet/hadis/program verisi yürütülebilirin içinde durur; JS yalnız ihtiyaç anında ayrıştırır ve
/// seçilenden başkasını tutmaz (modül önbelleği bellekte kalıcı şişmesin).
#[tauri::command]
fn data_json(name: String) -> Result<&'static str, String> {
    match name.as_str() {
        "ayetler" => Ok(include_str!("../../src/data/ayetler.json")),
        "hadisler" => Ok(include_str!("../../src/data/hadisler.json")),
        "program" => Ok(include_str!("../../src/data/program.json")),
        "vecizeler" => Ok(include_str!("../../src/data/vecizeler.json")),
        "fikralar" => Ok(include_str!("../../src/data/fikralar.json")),
        _ => Err("bilinmeyen veri".into()),
    }
}

const BACKUP_PREFIX: &str = "Seyit-yedek-";
const BACKUP_AUTO_DIR: &str = "yedekler";
const BACKUP_AUTO_KEEP: usize = 14;
const BACKUP_MAX_BYTES: u64 = 8 * 1024 * 1024;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum BackupSource {
    Manual,
    Auto,
}

fn is_stamp(d: &str) -> bool {
    d.len() == 8 && d.bytes().all(|b| b.is_ascii_digit())
}

fn backup_stamp_from_name(name: &str) -> Option<&str> {
    let stamp = name.strip_prefix(BACKUP_PREFIX)?.strip_suffix(".json")?;
    is_stamp(stamp).then_some(stamp)
}

/// Yalnız `Seyit-yedek-YYYYMMDD.json` adlarını süzer; ada göre en yeni `keep` dosya dışındakileri (silinecekleri) döndürür.
fn backups_to_prune<'a>(names: impl IntoIterator<Item = &'a str>, keep: usize) -> Vec<&'a str> {
    let mut valid: Vec<&'a str> = names
        .into_iter()
        .filter(|n| backup_stamp_from_name(n).is_some())
        .collect();
    valid.sort_unstable();
    if valid.len() <= keep {
        return Vec::new();
    }
    valid.truncate(valid.len() - keep);
    valid
}

fn parse_backup_id(id: &str) -> Option<(BackupSource, &str)> {
    let (src, stamp) = if let Some(s) = id.strip_prefix("elle:") {
        (BackupSource::Manual, s)
    } else if let Some(s) = id.strip_prefix("oto:") {
        (BackupSource::Auto, s)
    } else {
        return None;
    };
    is_stamp(stamp).then_some((src, stamp))
}

fn merge_backup_list<'a>(
    manual: impl IntoIterator<Item = &'a str>,
    auto: impl IntoIterator<Item = &'a str>,
) -> Vec<String> {
    let mut items: Vec<(&'a str, &'static str)> = manual
        .into_iter()
        .filter_map(|n| backup_stamp_from_name(n).map(|s| (s, "elle")))
        .chain(auto.into_iter().filter_map(|n| backup_stamp_from_name(n).map(|s| (s, "oto"))))
        .collect();
    items.sort_unstable_by(|a, b| b.0.cmp(a.0).then_with(|| a.1.cmp(b.1)));
    items.into_iter().map(|(s, kind)| format!("{kind}:{s}")).collect()
}

fn auto_backup_dir(app: &AppHandle) -> Result<std::path::PathBuf, String> {
    app.path()
        .app_data_dir()
        .map(|d| d.join(BACKUP_AUTO_DIR))
        .map_err(|e| e.to_string())
}

fn read_dir_names(dir: std::path::PathBuf) -> Vec<String> {
    std::fs::read_dir(dir)
        .into_iter()
        .flatten()
        .filter_map(|e| e.ok())
        .filter(|e| e.file_type().map(|t| t.is_file()).unwrap_or(false))
        .map(|e| e.file_name().to_string_lossy().into_owned())
        .collect()
}

/// Yedeği Belgeler\Seyit-yedek-YYYYMMDD.json olarak yazar; yolu döndürür. `stamp` 8 rakam olmalıdır.
#[tauri::command]
fn backup_export(app: AppHandle, stamp: String, json: String) -> Result<String, String> {
    if !is_stamp(&stamp) {
        return Err("geçersiz tarih damgası".into());
    }
    let dir = app.path().document_dir().map_err(|e| e.to_string())?;
    let path = dir.join(format!("{BACKUP_PREFIX}{stamp}.json"));
    std::fs::write(&path, json).map_err(|e| e.to_string())?;
    Ok(path.display().to_string())
}

/// Günlük otomatik yedeği `app_data_dir()/yedekler/Seyit-yedek-YYYYMMDD.json` olarak atomik yazar;
/// yalnız bu klasörde en yeni 14 otomatik yedek dışındakileri siler.
#[tauri::command]
fn backup_auto(app: AppHandle, stamp: String, json: String) -> Result<String, String> {
    if !is_stamp(&stamp) {
        return Err("geçersiz tarih damgası".into());
    }
    if json.len() as u64 > BACKUP_MAX_BYTES {
        return Err("yedek çok büyük".into()); // okunamayacak yedek yazılmaz, eskiler budanmaz
    }
    let dir = auto_backup_dir(&app)?;
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let path = dir.join(format!("{BACKUP_PREFIX}{stamp}.json"));
    let tmp = dir.join(format!("{BACKUP_PREFIX}{stamp}.json.tmp"));
    std::fs::write(&tmp, json).map_err(|e| {
        let _ = std::fs::remove_file(&tmp);
        e.to_string()
    })?;
    std::fs::rename(&tmp, &path).map_err(|e| {
        let _ = std::fs::remove_file(&tmp);
        e.to_string()
    })?;
    let names = read_dir_names(dir.clone());
    for old in backups_to_prune(names.iter().map(String::as_str), BACKUP_AUTO_KEEP) {
        let _ = std::fs::remove_file(dir.join(old));
    }
    Ok(path.display().to_string())
}

/// Belgeler'deki (`elle:<stamp>`) ve otomatik (`oto:<stamp>`) yedekleri yeniden eskiye listeler.
#[tauri::command]
fn backup_list(app: AppHandle) -> Vec<String> {
    let manual = app.path().document_dir().map(read_dir_names).unwrap_or_default();
    let auto = auto_backup_dir(&app).map(read_dir_names).unwrap_or_default();
    merge_backup_list(manual.iter().map(String::as_str), auto.iter().map(String::as_str))
}

/// Kimliği (`elle:<stamp>` veya `oto:<stamp>`) doğrulanmış yedek dosyasını okur (en çok 8 MB).
#[tauri::command]
fn backup_read(app: AppHandle, id: String) -> Result<String, String> {
    let (src, stamp) = parse_backup_id(&id).ok_or_else(|| "geçersiz yedek kimliği".to_string())?;
    let dir = match src {
        BackupSource::Manual => app.path().document_dir().map_err(|e| e.to_string())?,
        BackupSource::Auto => auto_backup_dir(&app)?,
    };
    let path = dir.join(format!("{BACKUP_PREFIX}{stamp}.json"));
    let meta = std::fs::metadata(&path).map_err(|e| e.to_string())?;
    if !meta.is_file() {
        return Err("yedek dosyası bulunamadı".into());
    }
    if meta.len() > BACKUP_MAX_BYTES {
        return Err("yedek dosyası çok büyük".into());
    }
    std::fs::read_to_string(&path).map_err(|e| e.to_string())
}

pub fn run() {
    tauri::Builder::default()
        // Tek örnek: ikinci açılışta mevcut maskot öne gelir.
        .plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
            if let Some(w) = app.get_webview_window("mascot") {
                let _ = w.show();
                let _ = w.set_always_on_top(true);
            }
            // Simgeye tekrar basıldı: panel açılır / öne gelir. Otomatik başlatma kopyası paneli açmaz.
            if !args.iter().any(|a| a == AUTOSTART_ARG) {
                open_panel(app, Some("today".to_string()));
            }
        }))
        .plugin(tauri_plugin_store::Builder::new().build())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_autostart::init(MacosLauncher::LaunchAgent, Some(vec![AUTOSTART_ARG])))
        .plugin(tauri_plugin_http::init())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, _shortcut, event| {
                    // Hızlı vazife: Ctrl+Alt+S paneli vazife ekleme formu odakta açar.
                    if event.state() == ShortcutState::Pressed {
                        open_panel(app, Some("quick".to_string()));
                    }
                })
                .build(),
        )
        .invoke_handler(tauri::generate_handler![
            quit,
            show_panel,
            data_json,
            backup_export,
            backup_auto,
            backup_list,
            backup_read
        ])
        .on_page_load(|webview, payload| {
            #[cfg(windows)]
            if payload.event() == PageLoadEvent::Finished {
                set_low_memory(webview);
            }
            #[cfg(not(windows))]
            let _ = (webview, payload);
        })
        .setup(|app| {
            build_mascot(app.handle())?;
            // Kısayol başka uygulamada tutuluyorsa sessizce vazgeçilir.
            let _ = app.global_shortcut().register("ctrl+alt+s");
            spawn_cursor_watch(app.handle().clone());
            // Elle açılışta (simge/kısayol) maskot ile birlikte panel (Bugün) açılır.
            if !std::env::args().any(|a| a == AUTOSTART_ARG) {
                open_panel(app.handle(), Some("today".to_string()));
            }
            let panel = MenuItem::with_id(app, "panel", "Paneli aç", true, None::<&str>)?;
            let mascot = MenuItem::with_id(app, "mascot", "Maskotu göster/gizle", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "Çıkış", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&panel, &mascot, &quit])?;
            let mut tray = TrayIconBuilder::new()
                .tooltip("Seyit")
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "panel" => open_panel(app, None),
                    "mascot" => toggle_mascot(app),
                    "quit" => app.exit(0),
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        open_panel(tray.app_handle(), None);
                    }
                });
            if let Some(icon) = app.default_window_icon() {
                tray = tray.icon(icon.clone());
            }
            tray.build(app)?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("Seyit başlatılamadı");
}
