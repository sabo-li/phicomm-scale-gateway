//! 斐讯 S7 / S7P 配网工具（Rust）：Esptouch + UDP 服务器地址下发。
//!
//! 电脑连 2.4G WiFi，关闭 VPN/代理；轻压秤体开机，显示 0.00 时轻按 RESET 进入配网（Wi-Fi 图标 + 两个 8 字两组对角线交替闪）。
//!   phicomm-scale-setup --ssid MyWiFi --server-ip 192.168.1.10
//!
//! 只用标准库 + rpassword；Linux 下自动识别 SSID/BSSID/本机 IP。

use std::io::{Read, Write};
use std::net::{Ipv4Addr, SocketAddr, TcpStream, UdpSocket};
use std::process::Command;
use std::sync::mpsc;
use std::thread;
use std::time::{Duration, Instant};

use phicomm_scale_gateway::esptouch;
use phicomm_scale_gateway::proto;

const LISTEN_PORTS: [u16; 3] = [7551, 7552, 7553];
const SCALE_REPLY_PORT: u16 = 7550;
const TARGET: (&str, u16) = ("255.255.255.255", 7001);
const GUIDE_MS: u64 = 2000;
const SEND_MS: u64 = 45000;
const INTERVAL_MS: u64 = 8;

struct Args {
    ssid: Option<String>,
    password: Option<String>,
    bssid: Option<String>,
    local_ip: Option<String>,
    server_ip: Option<String>,
    server_port: u16,
    http_port: u16,
    api_token: Option<String>,
    timeout: u64,
}

fn parse_args() -> Args {
    let mut args = Args {
        ssid: None,
        password: None,
        bssid: None,
        local_ip: None,
        server_ip: None,
        server_port: 30101,
        http_port: 8088,
        api_token: None,
        timeout: 120,
    };
    let mut iter = std::env::args().skip(1);
    while let Some(arg) = iter.next() {
        match arg.as_str() {
            "--ssid" => args.ssid = iter.next(),
            "--password" => args.password = iter.next(),
            "--bssid" => args.bssid = iter.next(),
            "--local-ip" => args.local_ip = iter.next(),
            "--server-ip" => args.server_ip = iter.next(),
            "--server-port" => {
                args.server_port = iter
                    .next()
                    .and_then(|value| value.parse().ok())
                    .unwrap_or(args.server_port)
            }
            "--http-port" => {
                args.http_port = iter
                    .next()
                    .and_then(|value| value.parse().ok())
                    .unwrap_or(args.http_port)
            }
            "--api-token" => args.api_token = iter.next().filter(|v| !v.trim().is_empty()),
            "--timeout" => {
                args.timeout = iter
                    .next()
                    .and_then(|value| value.parse().ok())
                    .unwrap_or(args.timeout)
            }
            "--help" | "-h" => {
                println!(
                    "phicomm-scale-setup\n\n  --ssid <名称>        2.4G WiFi 名称（默认自动识别）\n  --password <密码>    不填则交互输入\n  --bssid <MAC>        AP 的 BSSID（默认自动识别）\n  --local-ip <IP>      本机 WiFi IP（默认自动识别）\n  --server-ip <IP>     网关 IP（默认同 local-ip）\n  --server-port <端口> 秤上传端口（默认 30101）\n  --http-port <端口>   网关 HTTP 端口（默认 8088，用于自动绑定 MAC）\n  --api-token <口令>   若网关启用了 --api-token 时传入\n  --timeout <秒>       默认 120"
                );
                std::process::exit(0);
            }
            other => eprintln!("忽略参数: {}", other),
        }
    }
    args
}

fn command_output(program: &str, args: &[&str]) -> Option<String> {
    let output = Command::new(program).args(args).output().ok()?;
    Some(String::from_utf8_lossy(&output.stdout).to_string())
}

fn split_escaped(value: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut current = String::new();
    let mut chars = value.chars();
    while let Some(ch) = chars.next() {
        match ch {
            '\\' => {
                if let Some(next) = chars.next() {
                    current.push(next);
                }
            }
            ':' => out.push(std::mem::take(&mut current)),
            _ => current.push(ch),
        }
    }
    out.push(current);
    out
}

fn detect_wifi() -> (Option<String>, Option<String>) {
    let mut ssid: Option<String> = None;
    let mut bssid: Option<String> = None;

    // Linux: nmcli
    if let Some(out) = command_output(
        "nmcli",
        &["-t", "-f", "ACTIVE,SSID,BSSID", "dev", "wifi"],
    ) {
        for line in out.lines() {
            if !line.starts_with("yes:") {
                continue;
            }
            let parts = split_escaped(line);
            if parts.len() >= 3 {
                return (Some(parts[1].clone()), Some(parts[2].clone()));
            }
        }
    }

    // Linux: iwgetid / iw
    if ssid.is_none() {
        ssid = command_output("iwgetid", &["-r"])
            .map(|value| value.trim().to_string())
            .filter(|value| !value.is_empty());
    }
    if bssid.is_none() {
        if let Some(dev_out) = command_output("iw", &["dev"]) {
            if let Some(interface) = dev_out
                .lines()
                .find_map(|line| line.trim().strip_prefix("Interface "))
            {
                if let Some(link) = command_output("iw", &["dev", interface.trim(), "link"]) {
                    if let Some(pos) = link.find("Connected to ") {
                        let rest = &link[pos + "Connected to ".len()..];
                        let mac = rest.split_whitespace().next().unwrap_or("");
                        if !mac.is_empty() {
                            bssid = Some(mac.to_string());
                        }
                    }
                }
            }
        }
    }

    // macOS: airport -I（旧版，14.4+ 可能已移除）
    if ssid.is_none() || bssid.is_none() {
        let airport = "/System/Library/PrivateFrameworks/Apple80211.framework/Versions/Current/Resources/airport";
        if let Some(out) = command_output(airport, &["-I"]) {
            for line in out.lines() {
                let line = line.trim();
                if ssid.is_none() {
                    if let Some(value) = line.strip_prefix("SSID: ") {
                        ssid = Some(value.trim().to_string());
                    }
                }
                if bssid.is_none() {
                    if let Some(value) = line.strip_prefix("BSSID: ") {
                        bssid = Some(value.trim().to_string());
                    }
                }
            }
        }
    }

    // macOS: system_profiler（新版 macOS 的主要来源）
    if ssid.is_none() || bssid.is_none() {
        if let Some(out) = command_output("system_profiler", &["SPAirPortDataType"]) {
            let mut in_current = false;
            for line in out.lines() {
                let line = line.trim();
                if line == "Current Network Information:" {
                    in_current = true;
                    continue;
                }
                if !in_current {
                    continue;
                }
                if ssid.is_none() && line.ends_with(':') && !line.starts_with("BSSID") {
                    ssid = Some(line.trim_end_matches(':').to_string());
                    continue;
                }
                if bssid.is_none() {
                    if let Some(value) = line.strip_prefix("BSSID: ") {
                        bssid = Some(value.trim().to_string());
                    }
                }
                if ssid.is_some() && bssid.is_some() {
                    break;
                }
            }
        }
    }

    // macOS: networksetup 只能拿 SSID，作为最后兜底
    if ssid.is_none() {
        for device in ["en0", "en1"] {
            if let Some(out) = command_output("networksetup", &["-getairportnetwork", device]) {
                if let Some(pos) = out.find("Current Wi-Fi Network: ") {
                    let value = out[pos + "Current Wi-Fi Network: ".len()..].trim();
                    if !value.is_empty() {
                        ssid = Some(value.to_string());
                        break;
                    }
                }
            }
        }
    }

    (ssid, bssid)
}

fn detect_local_ip() -> Option<String> {
    // macOS：先找 Wi-Fi 网卡（可能是 en0 或 en1），避免误用有线网卡。
    if let Some(devices) = command_output("networksetup", &["-listallhardwareports"]) {
        let mut wifi = false;
        for line in devices.lines() {
            if line.trim() == "Hardware Port: Wi-Fi" {
                wifi = true;
                continue;
            }
            if wifi {
                if let Some(device) = line.trim().strip_prefix("Device: ") {
                    if let Some(out) = command_output("ipconfig", &["getifaddr", device.trim()]) {
                        let ip = out.trim();
                        if !ip.is_empty() {
                            return Some(ip.to_string());
                        }
                    }
                    wifi = false;
                }
            }
        }
    }
    for device in ["en0", "en1"] {
        if let Some(out) = command_output("ipconfig", &["getifaddr", device]) {
            let ip = out.trim();
            if !ip.is_empty() {
                return Some(ip.to_string());
            }
        }
    }

    if let Ok(socket) = UdpSocket::bind("0.0.0.0:0") {
        if socket.connect("8.8.8.8:80").is_ok() {
            if let Ok(addr) = socket.local_addr() {
                return Some(addr.ip().to_string());
            }
        }
    }
    if let Some(out) = command_output("ip", &["route", "get", "1.1.1.1"]) {
        if let Some(pos) = out.find(" src ") {
            let rest = &out[pos + 5..];
            if let Some(ip) = rest.split_whitespace().next() {
                return Some(ip.to_string());
            }
        }
    }
    None
}

#[derive(Debug)]
struct Handshake {
    kind: u8,
    mac: String,
    product: [u8; 8],
}

fn parse_handshake(packet: &[u8]) -> Option<Handshake> {
    let plain = proto::xor(packet);
    if plain.len() < 32 || plain[0] != 0x55 || plain[1] != 0xAA || plain[26] != 0 {
        return None;
    }
    let want = ((plain[30] as u16) << 8) | plain[31] as u16;
    if proto::crc16_modbus(&plain[2..28]) != want {
        return None;
    }
    let kind = plain[27];
    if kind != 0x10 && kind != 0x20 {
        return None;
    }
    let mac = plain[12..18]
        .iter()
        .map(|byte| format!("{:02X}", byte))
        .collect::<Vec<_>>()
        .join(":");
    let mut product = [0u8; 8];
    product.copy_from_slice(&plain[4..12]);
    Some(Handshake { kind, mac, product })
}

fn bind_mac_on_gateway(server_ip: &str, http_port: u16, api_token: &Option<String>, mac: &str) {
    let tail: String = mac
        .chars()
        .filter(|c| c.is_ascii_hexdigit())
        .rev()
        .take(4)
        .collect::<String>()
        .chars()
        .rev()
        .collect::<String>()
        .to_uppercase();
    let body = format!(r#"{{"mac":"{}","name":"体脂秤 {}"}}"#, mac, tail);
    let addr = format!("{}:{}", server_ip, http_port);
    let stream = addr
        .parse::<SocketAddr>()
        .ok()
        .and_then(|sock| TcpStream::connect_timeout(&sock, Duration::from_secs(2)).ok());
    let Some(mut stream) = stream else {
        println!("  提示：未连上网关 HTTP ({})，如需绑定请在小程序/网页中确认。", addr);
        return;
    };
    let _ = stream.set_read_timeout(Some(Duration::from_secs(2)));
    let _ = stream.set_write_timeout(Some(Duration::from_secs(2)));
    let auth_header = api_token
        .as_deref()
        .map(|t| format!("Authorization: Bearer {}\r\n", t))
        .unwrap_or_default();
    let req = format!(
        "POST /api/devices HTTP/1.1\r\nHost: {}\r\nContent-Type: application/json\r\n{}Content-Length: {}\r\nConnection: close\r\n\r\n{}",
        addr,
        auth_header,
        body.len(),
        body
    );
    if stream.write_all(req.as_bytes()).is_ok() {
        let mut resp = [0u8; 256];
        if let Ok(n) = stream.read(&mut resp) {
            let head = String::from_utf8_lossy(&resp[..n]);
            if head.starts_with("HTTP/1.1 200") || head.starts_with("HTTP/1.0 200") {
                println!("  已自动在网关绑定设备 {}", mac);
                return;
            }
        }
    }
    println!("  提示：自动绑定设备未返回 200，可检查网关端口或 --api-token。");
}

fn build_server_reply(
    mac: &str,
    server_ip: &str,
    server_port: u16,
    product: &[u8; 8],
) -> Result<Vec<u8>, String> {
    let ip: Ipv4Addr = server_ip
        .parse()
        .map_err(|_| format!("服务器 IP 格式错误: {}", server_ip))?;
    let mac_parts: Vec<&str> = mac.split(':').collect();
    if mac_parts.len() != 6 {
        return Err("MAC 格式错误".to_string());
    }
    let mut mac_bytes = [0u8; 6];
    for (i, part) in mac_parts.iter().enumerate() {
        mac_bytes[i] = u8::from_str_radix(part, 16).map_err(|_| "MAC 格式错误".to_string())?;
    }

    let mut p = vec![0u8; 48];
    p[0..4].copy_from_slice(&[0x55, 0xAA, 0x00, 48]);
    p[4..12].copy_from_slice(product);
    p[18..24].copy_from_slice(&mac_bytes);
    p[26] = 0x40;
    p[27] = 0x10;
    p[28..32].copy_from_slice(&ip.octets());
    p[32] = (server_port >> 8) as u8;
    p[33] = (server_port & 0xFF) as u8;
    Ok(proto::seal(&p))
}

enum Event {
    Packet(Vec<u8>, SocketAddr),
    Error(u16, String),
}

fn listener(port: u16, tx: mpsc::Sender<Event>) {
    let socket = match UdpSocket::bind(("0.0.0.0", port)) {
        Ok(socket) => socket,
        Err(err) => {
            let _ = tx.send(Event::Error(port, err.to_string()));
            return;
        }
    };
    let _ = socket.set_read_timeout(Some(Duration::from_millis(500)));
    let mut buffer = [0u8; 2048];
    loop {
        match socket.recv_from(&mut buffer) {
            Ok((size, addr)) => {
                if tx.send(Event::Packet(buffer[..size].to_vec(), addr)).is_err() {
                    return;
                }
            }
            Err(err)
                if err.kind() == std::io::ErrorKind::WouldBlock
                    || err.kind() == std::io::ErrorKind::TimedOut => {}
            Err(_) => return,
        }
    }
}

fn esptouch_sender(
    guide: Vec<Vec<u8>>,
    data: Vec<Vec<u8>>,
    local_ip: &str,
) -> thread::JoinHandle<()> {
    let local_ip = local_ip.to_string();
    thread::spawn(move || {
        let bind_addr = format!("{}:0", local_ip);
        let socket = match UdpSocket::bind(&bind_addr) {
            Ok(socket) => socket,
            Err(_) => match UdpSocket::bind("0.0.0.0:0") {
                Ok(socket) => socket,
                Err(err) => {
                    eprintln!("创建 UDP socket 失败: {}", err);
                    return;
                }
            },
        };
        if let Err(err) = socket.set_broadcast(true) {
            eprintln!("开启广播失败: {}", err);
            return;
        }
        println!("  Esptouch 广播中（约 45 秒）…");

        let start = Instant::now();
        while start.elapsed().as_millis() < GUIDE_MS as u128 {
            for packet in &guide {
                if let Err(err) = socket.send_to(packet, TARGET) {
                    eprintln!("广播失败: {}", err);
                    return;
                }
                thread::sleep(Duration::from_millis(INTERVAL_MS));
            }
        }

        let start = Instant::now();
        while start.elapsed().as_millis() < SEND_MS as u128 {
            for packet in &data {
                if let Err(err) = socket.send_to(packet, TARGET) {
                    eprintln!("广播失败: {}", err);
                    return;
                }
                thread::sleep(Duration::from_millis(INTERVAL_MS));
            }
        }
    })
}

fn main() {
    let args = parse_args();

    let (mut ssid, mut bssid) = (args.ssid.clone(), args.bssid.clone());
    if ssid.is_none() || bssid.is_none() {
        if cfg!(target_os = "macos") {
            eprintln!("正在识别 Wi-Fi（macOS 可能需要几秒）…");
        }
        let (auto_ssid, auto_bssid) = detect_wifi();
        if ssid.is_none() {
            ssid = auto_ssid;
        }
        if bssid.is_none() {
            bssid = auto_bssid;
        }
    }
    let ssid = match ssid {
        Some(value) => value,
        None => {
            eprintln!("未能自动识别 WiFi 名称，请用 --ssid 指定。");
            std::process::exit(2);
        }
    };

    let password = match args.password.clone() {
        Some(value) => value,
        None => match rpassword::prompt_password("WiFi 密码（输入不显示）: ") {
            Ok(value) => value,
            Err(err) => {
                eprintln!("读取密码失败: {}", err);
                std::process::exit(2);
            }
        },
    };

    let local_ip = match args.local_ip.clone().or_else(detect_local_ip) {
        Some(value) => value,
        None => {
            eprintln!("未能识别本机 IP，请用 --local-ip 指定。");
            std::process::exit(2);
        }
    };
    let server_ip = args.server_ip.clone().unwrap_or_else(|| local_ip.clone());
    let bssid = match bssid {
        Some(value) => value,
        None => {
            eprintln!("警告：未能识别 2.4G AP 的 BSSID，将使用占位值 00:00:00:00:00:00。");
            eprintln!("如果配网卡在“等待握手包”，请用 --bssid 指定 2.4G Wi-Fi 的 BSSID。");
            "00:00:00:00:00:00".to_string()
        }
    };

    println!("{}", "=".repeat(56));
    println!("WiFi      : {}", ssid);
    println!("BSSID     : {}", bssid);
    println!("本机 IP   : {}", local_ip);
    println!("网关地址  : {}:{}", server_ip, args.server_port);
    println!("{}", "=".repeat(56));
    let local_prefix: Vec<&str> = local_ip.split('.').take(3).collect();
    let server_prefix: Vec<&str> = server_ip.split('.').take(3).collect();
    if local_prefix != server_prefix {
        println!("警告：网关 IP 与本机不在同一 /24，秤可能连不上；请确认 --server-ip。");
        println!();
    }
    println!("请确认：电脑连的是 2.4G WiFi、没有开 VPN/代理；");
    println!("秤已轻压开机：Wi-Fi 图标闪烁，两个 8 字的“左上+右下”/“右上+左下”两组对角线交替闪（轻按 RESET 进入，不是长按）。");
    println!();

    let (guide, data) = match esptouch::build_packets(&ssid, &bssid, &password, &local_ip) {
        Ok(value) => value,
        Err(err) => {
            eprintln!("生成 Esptouch 数据失败: {}", err);
            std::process::exit(2);
        }
    };

    let (tx, rx) = mpsc::channel::<Event>();
    for port in LISTEN_PORTS {
        let tx = tx.clone();
        thread::spawn(move || listener(port, tx));
    }
    drop(tx);
    let _sender = esptouch_sender(guide, data, &local_ip);

    let deadline = Instant::now() + Duration::from_secs(args.timeout);
    let reply_socket = match UdpSocket::bind("0.0.0.0:0") {
        Ok(socket) => socket,
        Err(err) => {
            eprintln!("创建回包 socket 失败: {}", err);
            std::process::exit(2);
        }
    };

    let mut got_connected = false;
    let mut confirmed = false;

    while Instant::now() < deadline && !confirmed {
        let event = match rx.recv_timeout(Duration::from_millis(500)) {
            Ok(event) => event,
            Err(_) => continue,
        };
        let (packet, addr) = match event {
            Event::Error(port, message) => {
                eprintln!("端口 {} 监听失败: {}", port, message);
                std::process::exit(2);
            }
            Event::Packet(packet, addr) => (packet, addr),
        };
        let info = match parse_handshake(&packet) {
            Some(info) => info,
            None => continue,
        };
        match info.kind {
            0x10 => {
                println!("秤已连上 WiFi：{}  MAC={}", addr.ip(), info.mac);
                bind_mac_on_gateway(&server_ip, args.http_port, &args.api_token, &info.mac);
                let reply = match build_server_reply(
                    &info.mac,
                    &server_ip,
                    args.server_port,
                    &info.product,
                ) {
                    Ok(reply) => reply,
                    Err(err) => {
                        eprintln!("构造回包失败: {}", err);
                        continue;
                    }
                };
                for _ in 0..3 {
                    let _ = reply_socket.send_to(&reply, (addr.ip(), SCALE_REPLY_PORT));
                    thread::sleep(Duration::from_millis(200));
                }
                got_connected = true;
                println!(
                    "已把网关地址 {}:{} 发给秤，等待确认…",
                    server_ip, args.server_port
                );
            }
            0x20 => {
                println!("秤已确认服务器地址：{}", info.mac);
                confirmed = true;
                break;
            }
            _ => {}
        }
    }

    if confirmed {
        println!("\n配网成功。现在踩上秤称一次，网关日志应出现『入库』。");
    } else if got_connected {
        println!("\n已发送网关地址，但没等到确认包。多数情况下秤已经会连网关；");
        println!("请踩秤试一次，若网关没收到，检查 IP/端口和防火墙。");
    } else {
        println!("\n超时：没有收到秤的握手包。请检查：");
        println!("  1. 电脑连的是 2.4G WiFi（不是 5G），VPN/代理已关闭；");
        println!("  2. 秤处于配网状态：Wi-Fi 图标闪烁，两个 8 字的“左上+右下”/“右上+左下”两组对角线交替闪（轻压开机，显示 0.00 时轻按 RESET，不是长按）；");
        println!("  3. 防火墙允许 UDP 7551~7553；");
        println!("  4. 换个离路由器近的位置再试。");
        std::process::exit(1);
    }
}
