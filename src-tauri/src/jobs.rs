use std::collections::HashMap;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{SystemTime, UNIX_EPOCH};

use serde::Serialize;
use serde_json::Value;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct JobInfo {
    pub id: String,
    pub kind: String,
    pub state: String,
    pub progress: u8,
    pub message: String,
    pub log: Vec<String>,
    pub result: Option<Value>,
    pub error: Option<String>,
}

#[derive(Clone, Default)]
pub struct Jobs {
    inner: Arc<Mutex<HashMap<String, JobInfo>>>,
    counter: Arc<AtomicU64>,
}

impl Jobs {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn create(&self, kind: &str) -> String {
        let millis = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|duration| duration.as_millis())
            .unwrap_or_default();
        let counter = self.counter.fetch_add(1, Ordering::Relaxed);
        let id = format!("job-{millis}-{counter}");
        let job = JobInfo {
            id: id.clone(),
            kind: kind.to_string(),
            state: "queued".to_string(),
            progress: 0,
            message: "排队中".to_string(),
            log: Vec::new(),
            result: None,
            error: None,
        };
        if let Ok(mut jobs) = self.inner.lock() {
            jobs.insert(id.clone(), job);
        }
        id
    }

    pub fn get(&self, id: &str) -> Option<JobInfo> {
        self.inner.lock().ok()?.get(id).cloned()
    }

    pub fn running(&self, id: &str, message: impl Into<String>) {
        self.update(id, |job| {
            job.state = "running".to_string();
            job.message = message.into();
        });
    }

    pub fn log(&self, id: &str, line: impl Into<String>) {
        self.update(id, |job| {
            job.log.push(line.into());
            if job.log.len() > 500 {
                job.log.remove(0);
            }
        });
    }

    pub fn progress(&self, id: &str, value: u8, message: impl Into<String>) {
        self.update(id, |job| {
            job.progress = value.min(100);
            job.message = message.into();
        });
    }

    pub fn finish(&self, id: &str, message: impl Into<String>, result: Value) {
        self.update(id, |job| {
            job.state = "done".to_string();
            job.progress = 100;
            job.message = message.into();
            job.result = Some(result);
            job.error = None;
        });
    }

    pub fn fail(&self, id: &str, error: impl Into<String>) {
        self.update(id, |job| {
            job.state = "error".to_string();
            job.message = "任务失败".to_string();
            job.error = Some(error.into());
        });
    }

    fn update(&self, id: &str, update: impl FnOnce(&mut JobInfo)) {
        if let Ok(mut jobs) = self.inner.lock() {
            if let Some(job) = jobs.get_mut(id) {
                update(job);
            }
        }
    }
}
