fn main() {
    use serde_json::{json, Value};
    println!("cargo:rerun-if-changed=../.env.local");
    println!("cargo:rerun-if-env-changed=VITE_SUPABASE_URL");
    println!("cargo:rerun-if-env-changed=VITE_SUPABASE_ANON_KEY");
    let file = std::fs::read_to_string("../.env.local").unwrap_or_default();
    let setting = |key: &str| -> String {
        std::env::var(key).unwrap_or_else(|_| file.lines().filter_map(|line| line.trim().strip_prefix("export ").unwrap_or(line.trim()).split_once('='))
            .find(|(k, _)| k.trim() == key).map(|(_, v)| v.trim().trim_matches(|c| c == '\'' || c == '"').to_string()).unwrap_or_default())
    };
    let url = setting("VITE_SUPABASE_URL");
    if !url.is_empty() && !setting("VITE_SUPABASE_ANON_KEY").is_empty() {
        let origin = url.trim_end_matches('/');
        let host = origin.strip_prefix("https://").expect("Supabase URL must use HTTPS");
        let project = host.strip_suffix(".supabase.co").expect("Supabase project host required");
        assert!(!project.is_empty() && project.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-'), "Invalid Supabase project host");
        let base: Value = serde_json::from_str(&std::fs::read_to_string("tauri.conf.json").unwrap()).unwrap();
        let mut config: Value = serde_json::from_str(&std::env::var("TAURI_CONFIG").unwrap_or_else(|_| "{}".into())).unwrap();
        let csp = config.pointer("/app/security/csp").and_then(Value::as_str)
            .or_else(|| base.pointer("/app/security/csp").and_then(Value::as_str)).unwrap();
        let mut found = false;
        let mut directives: Vec<String> = csp.split(';').map(|part| {
            if part.trim_start().starts_with("connect-src ") { found = true; format!("{} {}", part, origin) }
            else { part.to_string() }
        }).collect();
        if !found { directives.push(format!("connect-src 'self' {}", origin)); }
        let csp = directives.join(";");
        config["app"]["security"]["csp"] = json!(csp);
        let mut caps = config.pointer("/app/security/capabilities").and_then(Value::as_array).cloned().unwrap_or_else(|| vec![json!("default")]);
        caps.push(json!({ "identifier": "supabase-sync", "windows": ["mascot", "panel"], "permissions": [{ "identifier": "http:default", "allow": [{ "url": format!("{}/*", origin) }] }] }));
        config["app"]["security"]["capabilities"] = json!(caps);
        let merged = config.to_string();
        std::env::set_var("TAURI_CONFIG", &merged);
        println!("cargo:rustc-env=TAURI_CONFIG={}", merged);
    }
    tauri_build::build()
}
