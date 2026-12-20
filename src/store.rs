//! JSONL 存储：测量记录、档案、设备在线状态。

use std::fs::{self, File, OpenOptions};
use std::io::{self, BufRead, BufReader, Write};
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use chrono::{Datelike, Local, NaiveDate, NaiveDateTime};
use serde_json::{json, Value};

use crate::bodycomp;
use crate::proto;

const TIME_FMT: &str = "%Y-%m-%d %H:%M:%S";

#[derive(Debug, Clone)]
pub struct RecordRow {
    pub id: u64,
    pub mac: String,
    pub measured_at: String,
    pub weight_kg: f64,
    pub weight_centi: u16,
    pub impedance_ohm: f64,
    pub data_type: u8,
    pub source: String,
    pub raw_hex: String,
    pub metrics: Value,
    pub fingerprint: String,
    pub created_at: String,
}

#[derive(Debug, Clone)]
pub struct Profile {
    pub name: String,
    pub height_cm: f64,
    pub age: i64,
    pub birth_date: String,
    pub sex: String,
    pub updated_at: String,
}

pub fn birth_date_for_age(age: i64) -> String {
    let year = Local::now().year() as i64 - age.max(1);
    format!("{}-01-01", year)
}

pub fn age_from_birth_date(value: &str) -> Option<i64> {
    let date = NaiveDate::parse_from_str(value, "%Y-%m-%d").ok()?;
    let today = Local::now().date_naive();
    let mut age = today.year() as i64 - date.year() as i64;
    if (today.month(), today.day()) < (date.month(), date.day()) {
        age -= 1;
    }
    Some(age)
}

impl Default for Profile {
    fn default() -> Self {
        Self {
            name: "我".to_string(),
            height_cm: 170.0,
            age: 30,
            birth_date: birth_date_for_age(30),
            sex: "male".to_string(),
            updated_at: now_string(),
        }
    }
}

impl Profile {
    pub fn effective_age(&self) -> i64 {
        age_from_birth_date(&self.birth_date)
            .filter(|a| (5..=120).contains(a))
            .unwrap_or(self.age)
    }

    pub fn json(&self) -> Value {
        json!({
            "id": 1,
            "name": self.name,
            "height_cm": self.height_cm,
            "age": self.effective_age(),
            "birth_date": self.birth_date,
            "sex": self.sex,
            "updated_at": self.updated_at,
        })
    }

    fn from_json(value: &Value) -> Option<Self> {
        let stored_age = value.get("age")?.as_i64()?;
        let birth_date = value
            .get("birth_date")
            .and_then(Value::as_str)
            .filter(|text| age_from_birth_date(text).is_some())
            .map(str::to_string)
            .unwrap_or_else(|| birth_date_for_age(stored_age));
        let age = age_from_birth_date(&birth_date)
            .filter(|a| (5..=120).contains(a))
            .unwrap_or(stored_age);
        // 旧版 profile.json 中可能遗留 target_weight_kg 字段，这里静默忽略以保持升级兼容。
        Some(Self {
            name: value.get("name")?.as_str()?.to_string(),
            height_cm: value.get("height_cm")?.as_f64()?,
            age,
            birth_date,
            sex: value.get("sex")?.as_str()?.to_string(),
            updated_at: value
                .get("updated_at")
                .and_then(Value::as_str)
                .unwrap_or("")
                .to_string(),
        })
    }
}

#[derive(Debug, Clone)]
pub struct DeviceRow {
    pub mac: String,
    pub name: String,
    pub active: bool,
    pub created_at: String,
    pub last_seen: String,
}

impl DeviceRow {
    pub fn json(&self) -> Value {
        json!({
            "mac": self.mac,
            "name": self.name,
            "active": self.active,
            "created_at": self.created_at,
            "last_seen": self.last_seen,
        })
    }

    fn from_json(value: &Value) -> Option<Self> {
        Some(Self {
            mac: normalize_mac(value.get("mac")?.as_str()?)?,
            name: value
                .get("name")
                .and_then(Value::as_str)
                .unwrap_or("体脂秤")
                .to_string(),
            active: value.get("active").and_then(Value::as_bool).unwrap_or(true),
            created_at: value
                .get("created_at")
                .and_then(Value::as_str)
                .unwrap_or("")
                .to_string(),
            last_seen: value
                .get("last_seen")
                .and_then(Value::as_str)
                .unwrap_or("")
                .to_string(),
        })
    }
}

fn normalize_mac(value: &str) -> Option<String> {
    let clean: String = value
        .chars()
        .filter(|c| c.is_ascii_hexdigit())
        .collect::<String>()
        .to_uppercase();
    if clean.len() != 12 {
        return None;
    }
    Some(
        clean
            .as_bytes()
            .chunks(2)
            .map(|pair| String::from_utf8_lossy(pair).to_string())
            .collect::<Vec<_>>()
            .join(":"),
    )
}

fn default_device_name(mac: &str) -> String {
    let tail = mac
        .chars()
        .filter(|c| c.is_ascii_hexdigit())
        .rev()
        .take(4)
        .collect::<String>();
    let tail: String = tail.chars().rev().collect();
    format!("体脂秤 {}", tail)
}

#[derive(Default)]
struct Device {
    last_seen: Option<String>,
    mac: Option<String>,
    ip: Option<String>,
}

struct Inner {
    records: Vec<RecordRow>,
    next_id: u64,
    profile: Profile,
    devices: Vec<DeviceRow>,
    device: Device,
}

pub struct Store {
    dir: PathBuf,
    records_path: PathBuf,
    profile_path: PathBuf,
    devices_path: PathBuf,
    inner: Mutex<Inner>,
}

fn now_string() -> String {
    Local::now().naive_local().format(TIME_FMT).to_string()
}

fn write_atomic(path: &Path, content: &str) -> io::Result<()> {
    let temp = path.with_extension("tmp");
    {
        let mut file = File::create(&temp)?;
        file.write_all(content.as_bytes())?;
        file.flush()?;
        let _ = file.sync_all();
    }
    fs::rename(temp, path)
}

fn fnv1a(value: &str) -> String {
    let mut hash: u64 = 0xcbf29ce484222325;
    for byte in value.as_bytes() {
        hash ^= *byte as u64;
        hash = hash.wrapping_mul(0x100000001b3);
    }
    format!("{:016x}", hash)
}

impl Store {
    pub fn open(dir: impl AsRef<Path>) -> io::Result<Self> {
        let dir = dir.as_ref().to_path_buf();
        fs::create_dir_all(&dir)?;
        let records_path = dir.join("records.jsonl");
        let profile_path = dir.join("profile.json");
        let devices_path = dir.join("devices.json");

        let mut records = Vec::new();
        let mut next_id = 1;
        if records_path.exists() {
            let file = File::open(&records_path)?;
            for line in BufReader::new(file).lines() {
                let line = line?;
                if line.trim().is_empty() {
                    continue;
                }
                if let Ok(value) = serde_json::from_str::<Value>(&line) {
                    if let Some(row) = record_from_json(&value) {
                        next_id = next_id.max(row.id + 1);
                        records.push(row);
                    }
                }
            }
        }

        let profile = if profile_path.exists() {
            fs::read_to_string(&profile_path)
                .ok()
                .and_then(|text| serde_json::from_str::<Value>(&text).ok())
                .and_then(|value| Profile::from_json(&value))
                .unwrap_or_default()
        } else {
            Profile::default()
        };

        let mut devices: Vec<DeviceRow> = if devices_path.exists() {
            fs::read_to_string(&devices_path)
                .ok()
                .and_then(|text| serde_json::from_str::<Value>(&text).ok())
                .and_then(|value| value.get("devices").cloned())
                .and_then(|value| value.as_array().cloned())
                .map(|items| items.iter().filter_map(DeviceRow::from_json).collect())
                .unwrap_or_default()
        } else {
            Vec::new()
        };
        if devices.is_empty() {
            if let Some(last) = records.iter().max_by(|a, b| {
                a.measured_at
                    .cmp(&b.measured_at)
                    .then_with(|| a.id.cmp(&b.id))
            }) {
                let mac = normalize_mac(&last.mac).unwrap_or_else(|| last.mac.clone());
                devices.push(DeviceRow {
                    name: default_device_name(&mac),
                    mac,
                    active: true,
                    created_at: now_string(),
                    last_seen: last.measured_at.clone(),
                });
            }
        }

        let store = Self {
            dir,
            records_path,
            profile_path,
            devices_path,
            inner: Mutex::new(Inner {
                records,
                next_id,
                profile,
                devices,
                device: Device::default(),
            }),
        };
        store.save_profile()?;
        store.save_devices()?;
        Ok(store)
    }

    pub fn dir(&self) -> &Path {
        &self.dir
    }

    pub fn profile(&self) -> Profile {
        let mut p = self.inner.lock().unwrap().profile.clone();
        p.age = p.effective_age();
        p
    }

    pub fn profile_json(&self) -> Value {
        self.profile().json()
    }

    pub fn set_profile(
        &self,
        name: &str,
        height_cm: f64,
        age: i64,
        sex: &str,
        birth_date: &str,
    ) -> Value {
        let mut inner = self.inner.lock().unwrap();
        inner.profile = Profile {
            name: name.to_string(),
            height_cm,
            age,
            birth_date: birth_date.to_string(),
            sex: sex.to_string(),
            updated_at: now_string(),
        };
        let value = inner.profile.json();
        let _ = self.save_profile_locked(&inner.profile);
        value
    }

    fn save_profile_locked(&self, profile: &Profile) -> io::Result<()> {
        let text = serde_json::to_string_pretty(&profile.json()).unwrap_or_default();
        write_atomic(&self.profile_path, &text)
    }

    fn save_profile(&self) -> io::Result<()> {
        let inner = self.inner.lock().unwrap();
        self.save_profile_locked(&inner.profile)
    }

    fn save_devices_locked(&self, devices: &[DeviceRow]) -> io::Result<()> {
        let list: Vec<Value> = devices.iter().map(DeviceRow::json).collect();
        let text = serde_json::to_string_pretty(&json!({"devices": list})).unwrap_or_default();
        write_atomic(&self.devices_path, &text)
    }

    fn save_devices(&self) -> io::Result<()> {
        let inner = self.inner.lock().unwrap();
        self.save_devices_locked(&inner.devices)
    }

    fn visible_macs(inner: &Inner) -> Option<Vec<String>> {
        if inner.devices.is_empty() {
            None
        } else {
            Some(
                inner
                    .devices
                    .iter()
                    .filter(|device| device.active)
                    .map(|device| device.mac.clone())
                    .collect(),
            )
        }
    }

    pub fn devices_json(&self) -> Value {
        let inner = self.inner.lock().unwrap();
        let devices: Vec<Value> = inner.devices.iter().map(DeviceRow::json).collect();
        json!(devices)
    }

    pub fn is_mac_allowed(&self, mac: &str) -> bool {
        let Some(mac) = normalize_mac(mac) else {
            return false;
        };
        let inner = self.inner.lock().unwrap();
        match Self::visible_macs(&inner) {
            None => true,
            Some(macs) => macs.iter().any(|item| item == &mac),
        }
    }

    pub fn bind_device(&self, mac: &str, name: Option<&str>) -> Result<Value, String> {
        let mac = normalize_mac(mac).ok_or_else(|| "MAC 格式错误".to_string())?;
        let clean_name = name
            .map(str::trim)
            .filter(|value| !value.is_empty())
            .map(|value| value.chars().take(24).collect::<String>());
        let mut inner = self.inner.lock().unwrap();
        let now = now_string();
        let value = if let Some(device) = inner.devices.iter_mut().find(|item| item.mac == mac) {
            device.active = true;
            if let Some(name) = clean_name {
                device.name = name;
            }
            device.last_seen = now;
            device.json()
        } else {
            let device = DeviceRow {
                mac: mac.clone(),
                name: clean_name.unwrap_or_else(|| default_device_name(&mac)),
                active: true,
                created_at: now.clone(),
                last_seen: now,
            };
            let value = device.json();
            inner.devices.push(device);
            value
        };
        let _ = self.save_devices_locked(&inner.devices);
        Ok(value)
    }

    pub fn unbind_device(&self, mac: &str) -> bool {
        let Some(mac) = normalize_mac(mac) else {
            return false;
        };
        let mut inner = self.inner.lock().unwrap();
        let found = if let Some(device) = inner.devices.iter_mut().find(|item| item.mac == mac) {
            device.active = false;
            true
        } else {
            false
        };
        if found {
            let _ = self.save_devices_locked(&inner.devices);
        }
        found
    }

    pub fn add_measurement(
        &self,
        record: &proto::Record,
        metrics: Value,
        raw_hex: String,
    ) -> io::Result<Option<u64>> {
        if !self.is_mac_allowed(&record.mac) {
            return Err(io::Error::new(
                io::ErrorKind::PermissionDenied,
                "设备未绑定",
            ));
        }
        let measured_at = record.measured_at.format(TIME_FMT).to_string();
        let impedance_ohm = proto::body_impedance(record);
        let fingerprint = fnv1a(&format!(
            "{}|{}|{}|{:?}",
            record.mac, measured_at, record.weight_centi, record.impedances
        ));

        let mut inner = self.inner.lock().unwrap();

        let current = record.measured_at;
        let mut upgrade_idx: Option<usize> = None;
        for (idx, existing) in inner.records.iter().enumerate().rev() {
            if existing.mac != record.mac || existing.weight_centi != record.weight_centi {
                continue;
            }
            if let Ok(prev) = NaiveDateTime::parse_from_str(&existing.measured_at, TIME_FMT) {
                if (current - prev).num_seconds().abs() <= 10 {
                    // 若前一条无阻抗而后一条有完整体脂阻抗，则升级覆盖前一条
                    if existing.impedance_ohm <= 0.0 && impedance_ohm > 0.0 {
                        upgrade_idx = Some(idx);
                        break;
                    }
                    return Ok(None);
                }
            }
        }

        if let Some(idx) = upgrade_idx {
            let upgraded_id = inner.records[idx].id;
            inner.records[idx].impedance_ohm = impedance_ohm;
            inner.records[idx].data_type = record.data_type;
            inner.records[idx].raw_hex = raw_hex;
            inner.records[idx].metrics = metrics;
            inner.records[idx].fingerprint = fingerprint;
            if let Some(normalized) = normalize_mac(&record.mac) {
                let now = now_string();
                if let Some(device) = inner.devices.iter_mut().find(|item| item.mac == normalized) {
                    device.last_seen = now;
                }
            }
            self.persist(&inner.records)?;
            let _ = self.save_devices_locked(&inner.devices);
            return Ok(Some(upgraded_id));
        }

        let id = inner.next_id;
        inner.next_id += 1;
        let row = RecordRow {
            id,
            mac: record.mac.clone(),
            measured_at,
            weight_kg: record.weight_kg,
            weight_centi: record.weight_centi,
            impedance_ohm,
            data_type: record.data_type,
            source: record.source.clone(),
            raw_hex,
            metrics,
            fingerprint,
            created_at: now_string(),
        };

        let line = serde_json::to_string(&record_json(&row)).unwrap_or_default();
        let mut file = OpenOptions::new()
            .create(true)
            .append(true)
            .open(&self.records_path)?;
        writeln!(file, "{}", line)?;
        file.flush()?;
        let _ = file.sync_all();

        inner.records.push(row);
        if let Some(normalized) = normalize_mac(&record.mac) {
            let now = now_string();
            if let Some(device) = inner.devices.iter_mut().find(|item| item.mac == normalized) {
                device.last_seen = now;
            }
        }
        let _ = self.save_devices_locked(&inner.devices);
        Ok(Some(id))
    }

    /// 用当前档案重新计算可见历史记录（或指定单条）的体成分估算值。
    pub fn recompute_records(&self, target_id: Option<u64>) -> io::Result<usize> {
        let mut inner = self.inner.lock().unwrap();
        let profile_height = inner.profile.height_cm;
        let profile_age = inner.profile.effective_age();
        let male = inner.profile.sex == "male";
        let macs = Self::visible_macs(&inner);
        let mut updated = 0usize;
        for row in inner.records.iter_mut() {
            if let Some(id) = target_id {
                if row.id != id {
                    continue;
                }
            }
            if let Some(ref allowed) = macs {
                if !allowed.iter().any(|m| m.eq_ignore_ascii_case(&row.mac)) {
                    continue;
                }
            }
            let prev_contact = row
                .metrics
                .get("contact")
                .and_then(Value::as_str)
                .map(str::to_string);
            let mut next_metrics = bodycomp::compute(
                row.weight_kg,
                profile_height,
                profile_age,
                male,
                row.impedance_ohm,
            );
            if let (Some(contact), Value::Object(ref mut map)) = (prev_contact, &mut next_metrics) {
                map.insert("contact".to_string(), json!(contact));
            }
            row.metrics = next_metrics;
            updated += 1;
        }
        if updated > 0 {
            self.persist(&inner.records)?;
        }
        Ok(updated)
    }

    fn visible_rows(inner: &Inner) -> Vec<RecordRow> {
        let macs = Self::visible_macs(inner);
        let mut rows: Vec<RecordRow> = inner
            .records
            .iter()
            .filter(|row| {
                macs.as_ref()
                    .map(|items| items.iter().any(|mac| mac.eq_ignore_ascii_case(&row.mac)))
                    .unwrap_or(true)
            })
            .cloned()
            .collect();
        rows.sort_by(|a, b| {
            b.measured_at
                .cmp(&a.measured_at)
                .then_with(|| b.id.cmp(&a.id))
        });
        rows
    }

    pub fn latest(&self) -> Option<RecordRow> {
        let inner = self.inner.lock().unwrap();
        Self::visible_rows(&inner).into_iter().next()
    }

    pub fn latest_with_previous(&self) -> (Option<RecordRow>, Option<RecordRow>) {
        let inner = self.inner.lock().unwrap();
        let mut rows = Self::visible_rows(&inner).into_iter();
        (rows.next(), rows.next())
    }

    pub fn records(
        &self,
        limit: usize,
        offset: usize,
        from: Option<&str>,
        to: Option<&str>,
    ) -> (Vec<RecordRow>, usize) {
        let inner = self.inner.lock().unwrap();
        let macs = Self::visible_macs(&inner);
        let to_end = to.map(|value| format!("{} 23:59:59", value));
        let mut items: Vec<RecordRow> = inner
            .records
            .iter()
            .filter(|row| {
                if let Some(macs) = macs.as_ref() {
                    if !macs.iter().any(|mac| mac.eq_ignore_ascii_case(&row.mac)) {
                        return false;
                    }
                }
                if let Some(from) = from {
                    if row.measured_at.as_str() < from {
                        return false;
                    }
                }
                if let Some(ref to_end) = to_end {
                    if row.measured_at.as_str() > to_end.as_str() {
                        return false;
                    }
                }
                true
            })
            .cloned()
            .collect();
        items.sort_by(|a, b| {
            b.measured_at
                .cmp(&a.measured_at)
                .then_with(|| b.id.cmp(&a.id))
        });
        let total = items.len();
        let items = items.into_iter().skip(offset).take(limit).collect();
        (items, total)
    }

    pub fn delete(&self, id: u64) -> bool {
        let mut inner = self.inner.lock().unwrap();
        let before = inner.records.len();
        inner.records.retain(|row| row.id != id);
        if inner.records.len() == before {
            return false;
        }
        let _ = self.persist(&inner.records);
        true
    }

    fn persist(&self, rows: &[RecordRow]) -> io::Result<()> {
        let mut out = String::new();
        for row in rows {
            out.push_str(&serde_json::to_string(&record_json(row)).unwrap_or_default());
            out.push('\n');
        }
        write_atomic(&self.records_path, &out)
    }

    pub fn touch_device(&self, mac: &str, ip: &str) {
        let mut inner = self.inner.lock().unwrap();
        let now = now_string();
        inner.device.last_seen = Some(now.clone());
        inner.device.mac = Some(mac.to_string());
        if !ip.is_empty() {
            inner.device.ip = Some(ip.to_string());
        }
        if let Some(normalized) = normalize_mac(mac) {
            if let Some(device) = inner.devices.iter_mut().find(|item| item.mac == normalized) {
                device.last_seen = now;
            }
        }
    }

    pub fn device_status(&self) -> Value {
        let inner = self.inner.lock().unwrap();
        let last_seen = inner.device.last_seen.clone();
        let online = last_seen
            .as_deref()
            .and_then(|value| NaiveDateTime::parse_from_str(value, TIME_FMT).ok())
            .map(|last| (Local::now().naive_local() - last).num_seconds() < 120)
            .unwrap_or(false);
        let count = Self::visible_rows(&inner).len();
        let devices = inner.devices.len();
        json!({
            "online": online,
            "last_seen": last_seen,
            "mac": inner.device.mac,
            "ip": inner.device.ip,
            "count": count,
            "devices": devices,
        })
    }

    pub fn export_rows(&self) -> Vec<RecordRow> {
        let inner = self.inner.lock().unwrap();
        let mut rows = Self::visible_rows(&inner);
        rows.reverse();
        rows
    }

    pub fn count(&self) -> usize {
        let inner = self.inner.lock().unwrap();
        Self::visible_rows(&inner).len()
    }
}

pub fn record_json(row: &RecordRow) -> Value {
    json!({
        "id": row.id,
        "mac": row.mac,
        "measured_at": row.measured_at,
        "weight_kg": row.weight_kg,
        "weight_centi": row.weight_centi,
        "impedance_ohm": row.impedance_ohm,
        "data_type": row.data_type,
        "source": row.source,
        "raw_hex": row.raw_hex,
        "metrics": row.metrics,
        "fingerprint": row.fingerprint,
        "created_at": row.created_at,
    })
}

fn record_from_json(value: &Value) -> Option<RecordRow> {
    Some(RecordRow {
        id: value.get("id")?.as_u64()?,
        mac: value.get("mac")?.as_str()?.to_string(),
        measured_at: value.get("measured_at")?.as_str()?.to_string(),
        weight_kg: value.get("weight_kg")?.as_f64()?,
        weight_centi: value.get("weight_centi")?.as_u64()? as u16,
        impedance_ohm: value
            .get("impedance_ohm")
            .and_then(Value::as_f64)
            .unwrap_or(0.0),
        data_type: value.get("data_type").and_then(Value::as_u64).unwrap_or(0) as u8,
        source: value
            .get("source")
            .and_then(Value::as_str)
            .unwrap_or("")
            .to_string(),
        raw_hex: value
            .get("raw_hex")
            .and_then(Value::as_str)
            .unwrap_or("")
            .to_string(),
        metrics: value.get("metrics").cloned().unwrap_or_else(|| json!({})),
        fingerprint: value
            .get("fingerprint")
            .and_then(Value::as_str)
            .unwrap_or("")
            .to_string(),
        created_at: value
            .get("created_at")
            .and_then(Value::as_str)
            .unwrap_or("")
            .to_string(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn temp_dir(label: &str) -> PathBuf {
        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("phicomm-test-{}-{}", label, stamp));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn record_line(id: u64, mac: &str, time: &str) -> String {
        serde_json::json!({
            "id": id,
            "mac": mac,
            "measured_at": time,
            "weight_kg": 70.0,
            "weight_centi": 7000,
            "impedance_ohm": 500.0,
            "data_type": 1,
            "source": "tcp",
            "raw_hex": "",
            "metrics": {"bmi": 22.0},
            "fingerprint": format!("fp-{}", id),
            "created_at": time,
        })
        .to_string()
    }

    #[test]
    fn birth_date_roundtrip() {
        assert_eq!(birth_date_for_age(30).len(), 10);
        assert!(age_from_birth_date("1990-01-01").unwrap() >= 30);
        assert!(age_from_birth_date("not-a-date").is_none());
    }

    #[test]
    fn device_bind_and_unbind() {
        let dir = temp_dir("devices");
        let store = Store::open(&dir).unwrap();
        let mac = "AA:BB:CC:11:22:33";
        assert!(store.is_mac_allowed(mac));
        store.bind_device(mac, Some("测试秤")).unwrap();
        assert!(store.is_mac_allowed(mac));
        assert!(store.unbind_device(mac));
        assert!(!store.is_mac_allowed(mac));
        store.bind_device(mac, None).unwrap();
        assert!(store.is_mac_allowed(mac));
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn records_follow_active_devices() {
        let dir = temp_dir("records");
        let mac_a = "AA:BB:CC:11:22:33";
        let mac_b = "AA:BB:CC:DD:EE:FF";
        let lines = [
            record_line(1, mac_a, "2026-01-01 10:00:00"),
            record_line(2, mac_b, "2026-01-02 10:00:00"),
        ];
        fs::write(dir.join("records.jsonl"), lines.join("\n")).unwrap();
        let store = Store::open(&dir).unwrap();
        // 自动把最新记录设为 active
        assert_eq!(store.latest().unwrap().mac, mac_b);
        store.bind_device(mac_a, None).unwrap();
        assert_eq!(store.records(50, 0, None, None).1, 2);
        store.unbind_device(mac_a);
        assert_eq!(store.records(50, 0, None, None).1, 1);
        assert_eq!(store.latest().unwrap().mac, mac_b);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn impedance_upgrade_replaces_weight_only_record() {
        let dir = temp_dir("upgrade");
        let store = Store::open(&dir).unwrap();
        let now = Local::now().naive_local();
        let mac = "AA:BB:CC:11:22:33".to_string();

        let weight_only = proto::Record {
            cmd: proto::CMD_REPORT,
            mac: mac.clone(),
            weight_kg: 72.5,
            weight_centi: 7250,
            data_type: 0,
            impedances: vec![0; 6],
            impedance_layout: "be46",
            measured_at: now,
            source: "report".to_string(),
        };
        let id1 = store
            .add_measurement(&weight_only, json!({"has_body_fat": false, "bmi": 23.7}), String::new())
            .unwrap()
            .unwrap();

        let with_fat = proto::Record {
            impedances: vec![5000; 6],
            measured_at: now + chrono::Duration::seconds(3),
            ..weight_only
        };
        let id2 = store
            .add_measurement(&with_fat, json!({"has_body_fat": true, "body_fat_percent": 19.2}), String::new())
            .unwrap()
            .unwrap();

        assert_eq!(id1, id2);
        assert_eq!(store.count(), 1);
        let latest = store.latest().unwrap();
        assert_eq!(latest.impedance_ohm, 500.0);
        assert_eq!(latest.metrics.get("has_body_fat").and_then(Value::as_bool), Some(true));
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn profile_and_recompute() {
        let dir = temp_dir("recompute");
        let store = Store::open(&dir).unwrap();
        store.set_profile("测试", 175.0, 30, "male", "1996-01-01");
        let p = store.profile();
        assert_eq!(p.height_cm, 175.0);
        assert!(p.age >= 29);

        let now = Local::now().naive_local();
        let rec = proto::Record {
            cmd: proto::CMD_REPORT,
            mac: "AA:BB:CC:11:22:33".to_string(),
            weight_kg: 75.0,
            weight_centi: 7500,
            data_type: 1,
            impedances: vec![5000; 6],
            impedance_layout: "be46",
            measured_at: now,
            source: "report".to_string(),
        };
        let m1 = bodycomp::compute(75.0, 160.0, 30, true, 500.0);
        store.add_measurement(&rec, m1, String::new()).unwrap();
        let bmi_before = store.latest().unwrap().metrics["bmi"].as_f64().unwrap();

        let count = store.recompute_records(None).unwrap();
        assert_eq!(count, 1);
        let latest_metrics = store.latest().unwrap().metrics;
        let bmi_after = latest_metrics["bmi"].as_f64().unwrap();
        let ideal_after = latest_metrics["ideal_weight_kg"].as_f64().unwrap();
        assert!(bmi_after < bmi_before);
        assert!((ideal_after - 66.5).abs() < 0.05);
        let _ = fs::remove_dir_all(&dir);
    }
}
