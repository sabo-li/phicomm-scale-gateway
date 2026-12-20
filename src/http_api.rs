//! HTTP JSON API + 浏览器仪表盘（tiny_http，多工作线程防阻塞）。

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::thread;

use chrono::Local;
use serde_json::{json, Value};
use tiny_http::{Header, Method, Request, Response, Server, StatusCode};

use crate::store::{age_from_birth_date, birth_date_for_age, record_json, Store};

pub const VERSION: &str = "1.2.0";
const MAX_BODY_BYTES: u64 = 64 * 1024;
const HTTP_WORKERS: usize = 4;

fn header(name: &str, value: &str) -> Header {
    Header::from_bytes(name.as_bytes(), value.as_bytes()).unwrap()
}

fn respond(request: Request, status: u16, body: String, content_type: &str) {
    let response = Response::from_string(body)
        .with_status_code(StatusCode(status))
        .with_header(header("Content-Type", content_type))
        .with_header(header("Access-Control-Allow-Origin", "*"))
        .with_header(header(
            "Access-Control-Allow-Methods",
            "GET,POST,DELETE,OPTIONS",
        ))
        .with_header(header(
            "Access-Control-Allow-Headers",
            "Content-Type,Authorization",
        ))
        .with_header(header("Cache-Control", "no-store"));
    let _ = request.respond(response);
}

fn json_response(request: Request, status: u16, value: &Value) {
    let body = serde_json::to_string(value).unwrap_or_else(|_| "{}".to_string());
    respond(request, status, body, "application/json; charset=utf-8");
}

fn error(request: Request, status: u16, message: &str) {
    json_response(request, status, &json!({"ok": false, "error": message}));
}

fn now_string() -> String {
    Local::now()
        .naive_local()
        .format("%Y-%m-%d %H:%M:%S")
        .to_string()
}

fn percent_decode(value: &str) -> String {
    let bytes = value.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        match bytes[i] {
            b'+' => {
                out.push(b' ');
                i += 1;
            }
            b'%' if i + 2 < bytes.len() => {
                let hex = std::str::from_utf8(&bytes[i + 1..i + 3]).ok();
                if let Some(byte) = hex.and_then(|hex| u8::from_str_radix(hex, 16).ok()) {
                    out.push(byte);
                    i += 3;
                } else {
                    out.push(bytes[i]);
                    i += 1;
                }
            }
            byte => {
                out.push(byte);
                i += 1;
            }
        }
    }
    String::from_utf8_lossy(&out).to_string()
}

fn parse_query(query: &str) -> HashMap<String, String> {
    let mut map = HashMap::new();
    for pair in query.split('&') {
        if pair.is_empty() {
            continue;
        }
        let (key, value) = match pair.split_once('=') {
            Some((key, value)) => (key, value),
            None => (pair, ""),
        };
        map.insert(percent_decode(key), percent_decode(value));
    }
    map
}

fn read_body_limited(request: &mut Request) -> Result<String, &'static str> {
    let reader = request.as_reader();
    let mut buf = Vec::new();
    let mut chunk = [0u8; 4096];
    loop {
        let n = reader.read(&mut chunk).map_err(|_| "读取请求体失败")?;
        if n == 0 {
            break;
        }
        if buf.len() as u64 + n as u64 > MAX_BODY_BYTES {
            return Err("请求体超过大小限制");
        }
        buf.extend_from_slice(&chunk[..n]);
    }
    String::from_utf8(buf).map_err(|_| "请求体编码错误")
}

fn check_auth(request: &Request, query: &str, api_token: &Option<String>) -> bool {
    let Some(expected) = api_token.as_deref().filter(|t| !t.is_empty()) else {
        return true;
    };
    for h in request.headers() {
        if h.field.equiv("Authorization") {
            let val = h.value.as_str().trim();
            if let Some(tok) = val
                .strip_prefix("Bearer ")
                .or_else(|| val.strip_prefix("bearer "))
            {
                if tok.trim() == expected {
                    return true;
                }
            } else if val == expected {
                return true;
            }
        }
    }
    let params = parse_query(query);
    if params.get("token").map(String::as_str) == Some(expected) {
        return true;
    }
    false
}

fn csv_field(value: &str) -> String {
    if value.contains(',') || value.contains('"') || value.contains('\n') {
        format!("\"{}\"", value.replace('"', "\"\""))
    } else {
        value.to_string()
    }
}

fn num_field(metrics: &Value, key: &str, digits: usize) -> String {
    metrics
        .get(key)
        .and_then(Value::as_f64)
        .map(|value| format!("{:.*}", digits, value))
        .unwrap_or_default()
}

pub fn serve(
    addr: &str,
    store: Arc<Store>,
    web_dir: Option<PathBuf>,
    api_token: Option<String>,
) -> Result<(), Box<dyn std::error::Error + Send + Sync>> {
    let server = Arc::new(Server::http(addr)?);
    let web_dir = Arc::new(web_dir);
    let api_token = Arc::new(api_token);

    let mut handles = Vec::with_capacity(HTTP_WORKERS);
    for _ in 0..HTTP_WORKERS {
        let server = server.clone();
        let store = store.clone();
        let web_dir = web_dir.clone();
        let api_token = api_token.clone();
        handles.push(thread::spawn(move || {
            for request in server.incoming_requests() {
                handle(request, &store, &web_dir, &api_token);
            }
        }));
    }
    for h in handles {
        let _ = h.join();
    }
    Ok(())
}

fn handle(
    mut request: Request,
    store: &Store,
    web_dir: &Option<PathBuf>,
    api_token: &Option<String>,
) {
    let method = request.method().clone();
    let url = request.url().to_string();
    let (path, query) = match url.split_once('?') {
        Some((path, query)) => (path, query),
        None => (url.as_str(), ""),
    };

    if method == Method::Options {
        respond(request, 204, String::new(), "text/plain");
        return;
    }

    if path.starts_with("/api/") && path != "/api/health" && !check_auth(&request, query, api_token)
    {
        error(request, 401, "未授权：请配置正确的网关访问口令");
        return;
    }

    match (method, path) {
        (Method::Get, "/api/health") => {
            json_response(
                request,
                200,
                &json!({
                    "ok": true,
                    "version": VERSION,
                    "auth_required": api_token.as_deref().map(|t| !t.is_empty()).unwrap_or(false),
                }),
            );
        }
        (Method::Get, "/api/status") => {
            json_response(
                request,
                200,
                &json!({
                    "ok": true,
                    "version": VERSION,
                    "now": now_string(),
                    "device": store.device_status(),
                    "devices": store.devices_json(),
                    "profile": store.profile_json(),
                }),
            );
        }
        (Method::Get, "/api/devices") => {
            json_response(
                request,
                200,
                &json!({"ok": true, "devices": store.devices_json()}),
            );
        }
        (Method::Post, "/api/devices") => {
            let body = match read_body_limited(&mut request) {
                Ok(b) => b,
                Err(msg) => {
                    error(request, 413, msg);
                    return;
                }
            };
            let value: Value = match serde_json::from_str(&body) {
                Ok(value) => value,
                Err(_) => {
                    error(request, 400, "JSON 格式错误");
                    return;
                }
            };
            let mac = value.get("mac").and_then(Value::as_str).unwrap_or("");
            let name = value.get("name").and_then(Value::as_str);
            match store.bind_device(mac, name) {
                Ok(device) => {
                    json_response(request, 200, &json!({"ok": true, "device": device}));
                }
                Err(message) => error(request, 400, &message),
            }
        }
        (Method::Get, "/api/latest") => {
            let (latest, previous) = store.latest_with_previous();
            json_response(
                request,
                200,
                &json!({
                    "ok": true,
                    "profile": store.profile_json(),
                    "latest": latest.map(|row| record_json(&row)).unwrap_or(Value::Null),
                    "previous": previous.map(|row| record_json(&row)).unwrap_or(Value::Null),
                    "device": store.device_status(),
                }),
            );
        }
        (Method::Get, "/api/records") => {
            let params = parse_query(query);
            let limit = params
                .get("limit")
                .and_then(|value| value.parse::<usize>().ok())
                .unwrap_or(50)
                .clamp(1, 2000);
            let offset = params
                .get("offset")
                .and_then(|value| value.parse::<usize>().ok())
                .unwrap_or(0);
            let from = params
                .get("from")
                .map(String::as_str)
                .filter(|v| !v.is_empty());
            let to = params
                .get("to")
                .map(String::as_str)
                .filter(|v| !v.is_empty());
            let (items, total) = store.records(limit, offset, from, to);
            let items: Vec<Value> = items.iter().map(record_json).collect();
            json_response(
                request,
                200,
                &json!({
                    "ok": true,
                    "items": items,
                    "total": total,
                    "limit": limit,
                    "offset": offset,
                }),
            );
        }
        (Method::Post, "/api/records/recompute") => {
            let body = match read_body_limited(&mut request) {
                Ok(b) => b,
                Err(msg) => {
                    error(request, 413, msg);
                    return;
                }
            };
            let target_id = if body.trim().is_empty() {
                None
            } else {
                match serde_json::from_str::<Value>(&body) {
                    Ok(v) => v.get("id").and_then(Value::as_u64),
                    Err(_) => {
                        error(request, 400, "JSON 格式错误");
                        return;
                    }
                }
            };
            match store.recompute_records(target_id) {
                Ok(updated) => json_response(request, 200, &json!({"ok": true, "updated": updated})),
                Err(err) => error(request, 500, &format!("重算失败: {}", err)),
            }
        }
        (Method::Get, "/api/profile") => {
            json_response(
                request,
                200,
                &json!({"ok": true, "profile": store.profile_json()}),
            );
        }
        (Method::Post, "/api/profile") => {
            let body = match read_body_limited(&mut request) {
                Ok(b) => b,
                Err(msg) => {
                    error(request, 413, msg);
                    return;
                }
            };
            let value: Value = match serde_json::from_str(&body) {
                Ok(value) => value,
                Err(_) => {
                    error(request, 400, "JSON 格式错误");
                    return;
                }
            };
            let name = value
                .get("name")
                .and_then(Value::as_str)
                .unwrap_or("我")
                .trim()
                .chars()
                .take(20)
                .collect::<String>();
            let name = if name.is_empty() {
                "我".to_string()
            } else {
                name
            };
            let height = value.get("height_cm").and_then(Value::as_f64);
            let age_input = value.get("age").and_then(Value::as_i64);
            let birth_date_input = value
                .get("birth_date")
                .and_then(Value::as_str)
                .map(str::trim)
                .filter(|text| !text.is_empty());
            let sex = value
                .get("sex")
                .and_then(Value::as_str)
                .unwrap_or("male")
                .to_lowercase();

            let Some(height) = height else {
                error(request, 400, "参数格式错误");
                return;
            };
            let (age, birth_date) = if let Some(birth_date) = birth_date_input {
                match age_from_birth_date(birth_date) {
                    Some(age) => (age, birth_date.to_string()),
                    None => {
                        error(request, 400, "出生日期格式应为 YYYY-MM-DD");
                        return;
                    }
                }
            } else if let Some(age) = age_input {
                (age, birth_date_for_age(age))
            } else {
                error(request, 400, "请提供出生日期");
                return;
            };
            if !(50.0..=250.0).contains(&height) {
                error(request, 400, "身高需在 50–250 cm");
                return;
            }
            if !(5..=120).contains(&age) {
                error(request, 400, "年龄需在 5–120");
                return;
            }
            if sex != "male" && sex != "female" {
                error(request, 400, "性别只能是 male/female");
                return;
            }

            let profile = store.set_profile(&name, height, age, &sex, &birth_date);
            json_response(request, 200, &json!({"ok": true, "profile": profile}));
        }
        (Method::Delete, path) if path.starts_with("/api/devices/") => {
            let raw_mac = path
                .strip_prefix("/api/devices/")
                .unwrap_or("")
                .trim_end_matches('/');
            let mac = percent_decode(raw_mac);
            let ok = store.unbind_device(&mac);
            json_response(request, if ok { 200 } else { 404 }, &json!({"ok": ok}));
        }
        (Method::Delete, path) if path.starts_with("/api/records/") => {
            let id = path
                .strip_prefix("/api/records/")
                .unwrap_or("")
                .trim_end_matches('/')
                .parse::<u64>()
                .ok();
            match id {
                Some(id) => {
                    let ok = store.delete(id);
                    json_response(request, if ok { 200 } else { 404 }, &json!({"ok": ok}));
                }
                None => error(request, 400, "id 不合法"),
            }
        }
        (Method::Get, "/api/export.csv") => {
            let mut output = String::from(
                "\u{feff}id,measured_at,weight_kg,impedance_ohm,body_fat_percent,water_percent,bmi,muscle_percent,bone_kg,bmr_kcal,visceral_level,metabolic_age,body_score,source,mac\n",
            );
            for row in store.export_rows() {
                let m = &row.metrics;
                let fields = [
                    row.id.to_string(),
                    row.measured_at.clone(),
                    format!("{:.2}", row.weight_kg),
                    format!("{:.1}", row.impedance_ohm),
                    num_field(m, "body_fat_percent", 1),
                    num_field(m, "water_percent", 1),
                    num_field(m, "bmi", 1),
                    num_field(m, "muscle_percent", 1),
                    num_field(m, "bone_kg", 2),
                    num_field(m, "bmr_kcal", 0),
                    num_field(m, "visceral_level", 1),
                    num_field(m, "metabolic_age", 0),
                    num_field(m, "body_score", 0),
                    row.source.clone(),
                    row.mac.clone(),
                ];
                output.push_str(
                    &fields
                        .iter()
                        .map(|field| csv_field(field))
                        .collect::<Vec<_>>()
                        .join(","),
                );
                output.push('\n');
            }
            let response = Response::from_string(output)
                .with_status_code(StatusCode(200))
                .with_header(header("Content-Type", "text/csv; charset=utf-8"))
                .with_header(header(
                    "Content-Disposition",
                    "attachment; filename=\"phicomm-scale-records.csv\"",
                ))
                .with_header(header("Access-Control-Allow-Origin", "*"))
                .with_header(header(
                    "Access-Control-Allow-Headers",
                    "Content-Type,Authorization",
                ))
                .with_header(header("Cache-Control", "no-store"));
            let _ = request.respond(response);
        }
        (Method::Get, "/app") => {
            let response = Response::from_string(String::new())
                .with_status_code(StatusCode(302))
                .with_header(header("Location", "/app/"))
                .with_header(header("Cache-Control", "no-store"));
            let _ = request.respond(response);
        }
        (Method::Get, "/app/") => {
            serve_static(request, web_dir, "index.html");
        }
        (Method::Get, path) if path.starts_with("/app/") => {
            let rel = &path["/app/".len()..];
            serve_static(request, web_dir, rel);
        }
        (Method::Get, "/") => {
            respond(
                request,
                200,
                DASHBOARD.to_string(),
                "text/html; charset=utf-8",
            );
        }
        _ => error(request, 404, "not found"),
    }
}

fn content_type(path: &Path) -> &'static str {
    match path
        .extension()
        .and_then(|value| value.to_str())
        .unwrap_or("")
    {
        "html" => "text/html; charset=utf-8",
        "css" => "text/css; charset=utf-8",
        "js" => "application/javascript; charset=utf-8",
        "json" | "webmanifest" => "application/json; charset=utf-8",
        "png" => "image/png",
        "svg" => "image/svg+xml",
        "ico" => "image/x-icon",
        _ => "application/octet-stream",
    }
}

fn serve_static(request: Request, web_dir: &Option<PathBuf>, rel: &str) {
    let Some(dir) = web_dir else {
        error(request, 404, "未配置 --web-dir");
        return;
    };
    let rel = rel.trim_start_matches('/');
    if rel.is_empty() || rel.contains("..") || rel.contains('\\') || rel.starts_with('/') {
        error(request, 404, "not found");
        return;
    }
    let path = dir.join(rel);
    let data = match std::fs::read(&path) {
        Ok(data) => data,
        Err(_) => {
            error(request, 404, "not found");
            return;
        }
    };
    let response = Response::from_data(data)
        .with_status_code(StatusCode(200))
        .with_header(header("Content-Type", content_type(&path)))
        .with_header(header("Cache-Control", "no-store"));
    let _ = request.respond(response);
}

const DASHBOARD: &str = include_str!("dashboard.html");

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn percent_decode_handles_mac_colons() {
        assert_eq!(percent_decode("AA%3ABB%3ACC%3A11%3A22%3A33"), "AA:BB:CC:11:22:33");
        assert_eq!(percent_decode("a+b%20c"), "a b c");
    }
}
