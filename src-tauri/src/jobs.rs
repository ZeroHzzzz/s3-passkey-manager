use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{SystemTime, UNIX_EPOCH};

use serde::Serialize;
use serde_json::Value;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum JobState {
    Queued,
    Running,
    Done,
    Error,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct JobInfo {
    pub id: String,
    pub kind: String,
    pub state: JobState,
    pub progress: u8,
    pub message: String,
    pub log: Vec<String>,
    pub result: Option<Value>,
    pub error: Option<String>,
    pub error_code: Option<String>,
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
            state: JobState::Queued,
            progress: 0,
            message: "queued".to_string(),
            log: Vec::new(),
            result: None,
            error: None,
            error_code: None,
        };
        if let Ok(mut jobs) = self.inner.lock() {
            if jobs.len() >= 64 {
                if let Some(finished) = jobs
                    .iter()
                    .find(|(_, job)| matches!(job.state, JobState::Done | JobState::Error))
                    .map(|(id, _)| id.clone())
                {
                    jobs.remove(&finished);
                }
            }
            jobs.insert(id.clone(), job);
        }
        id
    }

    pub fn get(&self, id: &str) -> Option<JobInfo> {
        self.inner.lock().ok()?.get(id).cloned()
    }

    pub fn has_active(&self) -> bool {
        self.inner
            .lock()
            .map(|jobs| {
                jobs.values()
                    .any(|job| matches!(job.state, JobState::Queued | JobState::Running))
            })
            .unwrap_or(true)
    }

    pub fn running(&self, id: &str, message: impl Into<String>) {
        self.update(id, |job| {
            job.state = JobState::Running;
            job.message = message.into();
            job.error = None;
            job.error_code = None;
        });
    }

    pub fn log(&self, id: &str, line: impl Into<String>) {
        self.update(id, |job| {
            job.log.push(line.into());
            if job.log.len() > 500 {
                let excess = job.log.len() - 500;
                job.log.drain(0..excess);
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
            job.state = JobState::Done;
            job.progress = 100;
            job.message = message.into();
            job.result = Some(result);
            job.error = None;
            job.error_code = None;
        });
    }

    pub fn fail(&self, id: &str, code: &str, error: impl Into<String>) {
        self.update(id, |job| {
            job.state = JobState::Error;
            job.message = "failed".to_string();
            job.error = Some(error.into());
            job.error_code = Some(code.to_string());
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

/// Exclusive lease for a hardware operation. Presence polling deliberately
/// bypasses this gate; every explicit CTAP/DFU command acquires it.
#[derive(Clone, Default)]
pub struct OperationGate {
    active: Arc<AtomicBool>,
}

pub struct OperationGuard {
    active: Arc<AtomicBool>,
}

impl OperationGate {
    pub fn try_acquire(&self) -> Option<OperationGuard> {
        self.active
            .compare_exchange(false, true, Ordering::AcqRel, Ordering::Acquire)
            .ok()
            .map(|_| OperationGuard {
                active: Arc::clone(&self.active),
            })
    }

    pub fn is_active(&self) -> bool {
        self.active.load(Ordering::Acquire)
    }
}

impl Drop for OperationGuard {
    fn drop(&mut self) {
        self.active.store(false, Ordering::Release);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn operation_gate_is_exclusive_until_drop() {
        let gate = OperationGate::default();
        let first = gate.try_acquire().expect("first lease");
        assert!(gate.try_acquire().is_none());
        drop(first);
        assert!(gate.try_acquire().is_some());
    }

    #[test]
    fn active_jobs_are_visible_to_the_close_guard() {
        let jobs = Jobs::new();
        let id = jobs.create("firmware-update");
        assert!(jobs.has_active());
        jobs.running(&id, "writing");
        assert!(jobs.has_active());
        jobs.finish(&id, "done", serde_json::json!({}));
        assert!(!jobs.has_active());
    }

    #[test]
    fn job_log_is_bounded() {
        let jobs = Jobs::new();
        let id = jobs.create("firmware-update");
        for index in 0..510 {
            jobs.log(&id, format!("line {index}"));
        }
        let job = jobs.get(&id).unwrap();
        assert_eq!(job.log.len(), 500);
        assert_eq!(job.log.first().unwrap(), "line 10");
    }

    #[test]
    fn failure_carries_a_stable_code() {
        let jobs = Jobs::new();
        let id = jobs.create("firmware-update");
        jobs.fail(&id, "device_busy", "busy");
        let job = jobs.get(&id).unwrap();
        assert_eq!(job.state, JobState::Error);
        assert_eq!(job.error_code.as_deref(), Some("device_busy"));
    }
}
