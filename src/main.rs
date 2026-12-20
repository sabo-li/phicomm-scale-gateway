//! 斐讯 S7 本地网关：TCP 30101 + HTTP API + JSONL 存储。

use std::env;
use std::io::{self, Read, Write};
use std::net::{TcpListener, TcpStream, UdpSocket};
use std::path::Path;
use std::sync::Arc;
use std::thread;
use std::time::Duration;

use chrono::Local;
use serde_json::{json, Value};

use phicomm_scale_gateway::bodycomp;
use phicomm_scale_gateway::http_api;
use phicomm_scale_gateway::proto;
use phicomm_scale_gateway::store::Store;

struct Args {
    host: String,
    tcp_port: u16,
    http_port: u16,
    data_dir: String,
    web_dir: String,
    ack_style: String,
    api_token: Option<String>,
    verbose: bool,
}

fn env_str(key: &str, default: &str) -> String {
    env::var(key)
        .ok()
        .map(|v| v.trim().to_string())
        .filter(|v| !v.is_empty())
        .unwrap_or_else(|| default.to_string())
}

fn env_u16(key: &str, default: u16) -> u16 {
    env::var(key)
        .ok()
        .and_then(|v| v.trim().parse().ok())
        .unwrap_or(default)
}

fn parse_args() -> Args {
    let mut args = Args {
        host: env_str("PHICOMM_HOST", "0.0.0.0"),
        tcp_port: env_u16("PHICOMM_TCP_PORT", 30101),
        http_port: env_u16("PHICOMM_HTTP_PORT", 8088),
        data_dir: env_str("PHICOMM_DATA_DIR", "data"),
        web_dir: env_str("PHICOMM_WEB_DIR", "web"),
        ack_style: env_str("PHICOMM_ACK_STYLE", "py"),
        api_token: env::var("PHICOMM_API_TOKEN")
            .ok()
            .map(|v| v.trim().to_string())
            .filter(|v| !v.is_empty()),
        verbose: matches!(
            env::var("PHICOMM_VERBOSE").ok().as_deref(),
            Some("1") | Some("true") | Some("TRUE")
        ),
    };
    let mut iter = std::env::args().skip(1);
    while let Some(arg) = iter.next() {
        match arg.as_str() {
            "--host" => args.host = iter.next().unwrap_or(args.host),
            "--tcp-port" => {
                args.tcp_port = iter
                    .next()
                    .and_then(|value| value.parse().ok())
                    .unwrap_or(args.tcp_port)
            }
            "--http-port" => {
                args.http_port = iter
                    .next()
                    .and_then(|value| value.parse().ok())
                    .unwrap_or(args.http_port)
            }
            "--data-dir" | "--db" => args.data_dir = iter.next().unwrap_or(args.data_dir),
            "--web-dir" => args.web_dir = iter.next().unwrap_or(args.web_dir),
            "--ack-style" => {
                let value = iter.next().unwrap_or_default();
                if value == "py" || value == "go" {
                    args.ack_style = value;
                }
            }
            "--api-token" => {
                let value = iter.next().unwrap_or_default().trim().to_string();
                args.api_token = if value.is_empty() { None } else { Some(value) };
            }
            "--verbose" => args.verbose = true,
            "--help" | "-h" => {
                println!(
                    "phicomm-scale-gateway\n\n  --host 0.0.0.0\n  --tcp-port 30101\n  --http-port 8088\n  --data-dir data\n  --web-dir web\n  --ack-style py|go\n  --api-token <口令>\n  --verbose"
                );
                std::process::exit(0);
            }
            other => eprintln!("忽略参数: {}", other),
        }
    }
    args
}

fn local_ip() -> Option<String> {
    let socket = UdpSocket::bind("0.0.0.0:0").ok()?;
    socket.connect("8.8.8.8:80").ok()?;
    Some(socket.local_addr().ok()?.ip().to_string())
}

fn log(message: &str) {
    println!("{} {}", Local::now().format("%Y-%m-%d %H:%M:%S"), message);
}

fn to_hex(data: &[u8]) -> String {
    data.iter().map(|byte| format!("{:02x}", byte)).collect()
}

fn main() {
    let args = parse_args();
    let store = match Store::open(&args.data_dir) {
        Ok(store) => Arc::new(store),
        Err(err) => {
            eprintln!("打开数据目录失败: {}", err);
            std::process::exit(1);
        }
    };

    let tcp_store = store.clone();
    let tcp_host = args.host.clone();
    let tcp_port = args.tcp_port;
    let ack_style = args.ack_style.clone();
    let verbose = args.verbose;
    thread::spawn(move || {
        if let Err(err) = serve_tcp(&tcp_host, tcp_port, tcp_store, ack_style, verbose) {
            eprintln!("TCP 服务失败: {}", err);
        }
    });

    let http_addr = format!("{}:{}", args.host, args.http_port);
    let web_dir = Path::new(&args.web_dir);
    let web = if web_dir.is_dir() {
        Some(web_dir.to_path_buf())
    } else {
        None
    };

    log(&format!("秤上传端口 TCP {}:{}", args.host, tcp_port));
    log(&format!("网页/API   HTTP {}", http_addr));
    if let Some(ip) = local_ip() {
        log(&format!("仪表盘: http://{}:{}/", ip, args.http_port));
        if web.is_some() {
            log(&format!("网页版: http://{}:{}/app/", ip, args.http_port));
        }
    }
    if let Some(ref dir) = web {
        log(&format!("网页目录: {}", dir.display()));
    } else {
        log(&format!(
            "网页目录 {} 不存在，仅提供 API 和仪表盘",
            args.web_dir
        ));
    }
    if args.api_token.is_some() {
        log("API 鉴权: 已启用（Bearer Token）");
    }
    log(&format!("数据库目录: {}", store.dir().display()));

    if let Err(err) = http_api::serve(&http_addr, store, web, args.api_token) {
        eprintln!("HTTP 服务失败: {}", err);
        std::process::exit(1);
    }
}

fn serve_tcp(
    host: &str,
    port: u16,
    store: Arc<Store>,
    ack_style: String,
    verbose: bool,
) -> io::Result<()> {
    let listener = TcpListener::bind((host, port))?;
    for stream in listener.incoming() {
        match stream {
            Ok(stream) => {
                let store = store.clone();
                let ack_style = ack_style.clone();
                thread::spawn(move || {
                    if let Err(err) = handle_client(stream, &store, &ack_style, verbose) {
                        log(&format!("连接处理失败: {}", err));
                    }
                });
            }
            Err(err) => log(&format!("accept 失败: {}", err)),
        }
    }
    Ok(())
}

fn handle_client(
    mut stream: TcpStream,
    store: &Store,
    ack_style: &str,
    verbose: bool,
) -> io::Result<()> {
    let peer_addr = stream.peer_addr().ok();
    let peer = peer_addr
        .map(|addr| addr.to_string())
        .unwrap_or_default();
    let peer_ip = peer_addr
        .map(|addr| addr.ip().to_string())
        .unwrap_or_default();
    stream.set_read_timeout(Some(Duration::from_secs(120)))?;
    log(&format!("秤已连接 {}", peer));
    let mut buffer: Vec<u8> = Vec::new();
    let mut chunk = [0u8; 4096];
    let mut mac = String::new();

    loop {
        let read = match stream.read(&mut chunk) {
            Ok(0) => break,
            Ok(n) => n,
            Err(err)
                if err.kind() == io::ErrorKind::WouldBlock
                    || err.kind() == io::ErrorKind::TimedOut =>
            {
                log(&format!("连接超时 {}", peer));
                break;
            }
            Err(err) => return Err(err),
        };
        buffer.extend_from_slice(&chunk[..read]);
        if buffer.len() > 4096 {
            let discard = buffer.len() - 2;
            buffer.drain(..discard);
        }

        loop {
            let length = match proto::peek_frame_length(&buffer) {
                Some(length) => length,
                None => {
                    if buffer.len() < 4 {
                        break;
                    }
                    let skip = proto::resync_skip(&buffer);
                    if skip > 0 {
                        buffer.drain(..skip);
                        continue;
                    }
                    break;
                }
            };
            if buffer.len() < length {
                break;
            }
            let raw: Vec<u8> = buffer.drain(..length).collect();
            dispatch(&mut stream, &raw, store, ack_style, &peer_ip, verbose, &mut mac)?;
        }
    }

    if mac.is_empty() {
        log(&format!("秤断开 {}", peer));
    } else {
        log(&format!("秤断开 {} ({})", peer, mac));
    }
    Ok(())
}

fn dispatch(
    stream: &mut TcpStream,
    raw: &[u8],
    store: &Store,
    ack_style: &str,
    peer_ip: &str,
    verbose: bool,
    mac: &mut String,
) -> io::Result<()> {
    let plain = proto::xor(raw);
    if !proto::is_frame(&plain) || !proto::frame_is_valid(&plain) {
        log(&format!("无效帧 {}", to_hex(&raw[..raw.len().min(12)])));
        return Ok(());
    }

    let cmd = proto::cmd_of(&plain);
    let current_mac = proto::mac_of(&plain);
    *mac = current_mac.clone();
    store.touch_device(&current_mac, peer_ip);

    if verbose {
        log(&format!(
            "[verbose] cmd=0x{:04X} len={} mac={} ip={} hex={}",
            cmd,
            raw.len(),
            current_mac,
            peer_ip,
            to_hex(raw)
        ));
    }

    if cmd == proto::CMD_LOGIN {
        let ack = if ack_style == "go" {
            proto::build_login_ack_go(raw, &Local::now())
        } else {
            proto::build_login_ack(raw, &Local::now())
        };
        stream.write_all(&ack)?;
        log(&format!("登录 {}（ip={} ack={}）", current_mac, peer_ip, ack_style));
        return Ok(());
    }

    if cmd == proto::CMD_PING {
        let ack = if ack_style == "go" {
            proto::build_time_ack_go(raw, proto::CMD_PING_ACK, 32, &Local::now())
        } else {
            proto::build_time_ack(raw, proto::CMD_PING_ACK, 32, &Local::now())
        };
        stream.write_all(&ack)?;
        return Ok(());
    }

    if cmd == proto::CMD_REPORT || cmd == proto::CMD_RECORD {
        if !store.is_mac_allowed(&current_mac) {
            log(&format!("忽略未绑定设备 {}", current_mac));
            return Ok(());
        }
        let record = match proto::parse_record(&plain, Local::now().naive_local()) {
            Some(record) => record,
            None => {
                log("无法解析的称重帧");
                return Ok(());
            }
        };
        let impedance = proto::body_impedance(&record);
        let contact = proto::contact_quality(&record);
        let profile = store.profile();
        let mut metrics = bodycomp::compute(
            record.weight_kg,
            profile.height_cm,
            profile.age,
            profile.sex == "male",
            impedance,
        );
        if let Value::Object(ref mut map) = metrics {
            map.insert("contact".to_string(), json!(contact));
        }
        let fat_text = metrics
            .get("body_fat_percent")
            .and_then(|value| value.as_f64())
            .map(|value| format!("{:.1}", value))
            .unwrap_or_else(|| "-".to_string());
        let raw_hex = to_hex(raw);
        match store.add_measurement(&record, metrics, raw_hex) {
            Ok(Some(id)) => log(&format!(
                "入库 #{} {:.2} kg 阻抗 {:.1} Ω 体脂 {}% 接触={}",
                id, record.weight_kg, impedance, fat_text, contact
            )),
            Ok(None) => log(&format!("重复记录 {:.2} kg（已忽略）", record.weight_kg)),
            Err(err) => {
                log(&format!("入库失败，不回复 ACK: {}", err));
                return Ok(());
            }
        }

        let ack_cmd = if cmd == proto::CMD_REPORT {
            proto::CMD_REPORT_ACK
        } else {
            proto::CMD_RECORD_ACK
        };
        let length = plain[3] as usize;
        let ack = if ack_style == "go" {
            proto::build_time_ack_go(raw, ack_cmd, length, &Local::now())
        } else {
            proto::build_time_ack(raw, ack_cmd, length, &Local::now())
        };
        stream.write_all(&ack)?;
        return Ok(());
    }

    let length = plain[3] as usize;
    let ack = if ack_style == "go" {
        proto::build_time_ack_go(raw, cmd | 0x4000, length, &Local::now())
    } else {
        proto::build_time_ack(raw, cmd | 0x4000, length, &Local::now())
    };
    stream.write_all(&ack)?;
    Ok(())
}
