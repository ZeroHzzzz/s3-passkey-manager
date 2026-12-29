use std::io::Write;
use std::path::{Path, PathBuf};

use reqwest::Client;
use serde::Deserialize;
use sha2::{Digest, Sha256};
use thiserror::Error;

use crate::types::{ReleaseAsset, ReleaseInfo};

const DEFAULT_API: &str = "https://api.github.com/repos/polhenarejos/pico-fido/releases/latest";
const USER_AGENT: &str = "s3-passkey-manager/0.1";
const MAX_DOWNLOAD_SIZE: u64 = crate::image::MAX_IMAGE_SIZE;

#[derive(Debug, Error)]
pub enum ReleaseError {
    #[error("cannot reach GitHub: {0}")]
    Http(#[from] reqwest::Error),
    #[error("GitHub API returned HTTP {0}")]
    Status(u16),
    #[error("GitHub API rate limit or access denied")]
    Forbidden,
    #[error("invalid release metadata: {0}")]
    Invalid(String),
    #[error("firmware download failed: {0}")]
    Io(#[from] std::io::Error),
}

impl ReleaseError {
    pub fn code(&self) -> &'static str {
        match self {
            ReleaseError::Http(_) => "release_network",
            ReleaseError::Status(_) => "release_http_status",
            ReleaseError::Forbidden => "release_forbidden",
            ReleaseError::Invalid(_) => "release_invalid",
            ReleaseError::Io(_) => "release_io",
        }
    }
}

#[derive(Debug, Deserialize)]
struct GitHubRelease {
    tag_name: String,
    name: Option<String>,
    html_url: String,
    body: Option<String>,
    published_at: String,
    assets: Vec<GitHubAsset>,
}

#[derive(Debug, Deserialize)]
struct GitHubAsset {
    name: String,
    browser_download_url: String,
    size: u64,
    digest: Option<String>,
}

#[derive(Debug, Clone)]
pub struct DownloadedFirmware {
    pub path: PathBuf,
    pub sha256: String,
    pub size: u64,
}

pub struct ReleaseClient {
    client: Client,
    api_url: String,
}

impl ReleaseClient {
    pub fn new() -> Result<Self, ReleaseError> {
        let client = Client::builder()
            .user_agent(USER_AGENT)
            .timeout(std::time::Duration::from_secs(30))
            .build()?;
        Ok(Self {
            client,
            api_url: DEFAULT_API.to_string(),
        })
    }

    pub async fn latest(&self) -> Result<ReleaseInfo, ReleaseError> {
        let response = self
            .client
            .get(&self.api_url)
            .header(reqwest::header::ACCEPT, "application/vnd.github+json")
            .send()
            .await?;
        if response.status() == reqwest::StatusCode::FORBIDDEN {
            return Err(ReleaseError::Forbidden);
        }
        if !response.status().is_success() {
            return Err(ReleaseError::Status(response.status().as_u16()));
        }
        let payload: GitHubRelease = response.json().await?;
        let asset = pick_esp32s3_asset(&payload.assets)
            .ok_or_else(|| ReleaseError::Invalid("no ESP32-S3 merged firmware asset".into()))?;
        Ok(ReleaseInfo {
            tag: payload.tag_name,
            name: payload.name,
            html_url: payload.html_url,
            body: payload.body,
            published_at: payload.published_at,
            asset: ReleaseAsset {
                name: asset.name.clone(),
                url: asset.browser_download_url.clone(),
                size: asset.size,
                digest: asset.digest.clone(),
            },
        })
    }

    pub async fn download(
        &self,
        asset: &ReleaseAsset,
        directory: &Path,
    ) -> Result<DownloadedFirmware, ReleaseError> {
        std::fs::create_dir_all(directory)?;
        let file_name = Path::new(&asset.name)
            .file_name()
            .and_then(|name| name.to_str())
            .ok_or_else(|| ReleaseError::Invalid(format!("unsafe asset name: {}", asset.name)))?;
        let target = directory.join(file_name);

        let response = self
            .client
            .get(&asset.url)
            .header(reqwest::header::ACCEPT, "application/octet-stream")
            .send()
            .await?;
        if !response.status().is_success() {
            return Err(ReleaseError::Status(response.status().as_u16()));
        }
        let bytes = response.bytes().await?;
        if bytes.len() as u64 > MAX_DOWNLOAD_SIZE {
            return Err(ReleaseError::Invalid(
                "firmware download exceeds the size limit".into(),
            ));
        }
        if asset.size != 0 && bytes.len() as u64 != asset.size {
            return Err(ReleaseError::Invalid(format!(
                "firmware size mismatch: expected {}, got {}",
                asset.size,
                bytes.len()
            )));
        }
        if bytes.is_empty() {
            return Err(ReleaseError::Invalid("firmware download is empty".into()));
        }
        let sha256 = hex::encode(Sha256::digest(&bytes));
        if let Some(digest) = &asset.digest {
            let expected = digest.strip_prefix("sha256:").ok_or_else(|| {
                ReleaseError::Invalid(format!("unsupported asset digest: {digest}"))
            })?;
            if !expected.eq_ignore_ascii_case(&sha256) {
                return Err(ReleaseError::Invalid(
                    "firmware digest does not match the release metadata".into(),
                ));
            }
        }

        // A temporary file plus rename prevents a killed download from leaving
        // a truncated file that a later inspect command might trust.
        let mut temp = tempfile::NamedTempFile::new_in(directory)?;
        temp.write_all(&bytes)?;
        temp.as_file().sync_all()?;
        temp.persist(&target)
            .map_err(|error| ReleaseError::Io(error.error))?;

        Ok(DownloadedFirmware {
            path: target,
            sha256,
            size: bytes.len() as u64,
        })
    }
}

fn is_esp32s3_asset(name: &str) -> bool {
    let lower = name.to_ascii_lowercase();
    lower.ends_with(".bin")
        && lower.contains("pico_fido")
        && (lower.contains("esp32s3") || lower.contains("esp32-s3"))
}

fn pick_esp32s3_asset(assets: &[GitHubAsset]) -> Option<&GitHubAsset> {
    assets.iter().find(|asset| is_esp32s3_asset(&asset.name))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn picks_only_the_esp32s3_asset() {
        let assets = vec![
            GitHubAsset {
                name: "pico_fido_esp32s2-8.4.bin".into(),
                browser_download_url: "s2".into(),
                size: 1,
                digest: None,
            },
            GitHubAsset {
                name: "pico_fido_esp32s3-8.4.bin".into(),
                browser_download_url: "s3".into(),
                size: 2,
                digest: None,
            },
            GitHubAsset {
                name: "pico_fido_esp32-s3_8.0.bin".into(),
                browser_download_url: "old".into(),
                size: 3,
                digest: None,
            },
        ];
        let picked = pick_esp32s3_asset(&assets).expect("asset");
        assert_eq!(picked.browser_download_url, "s3");
    }

    #[test]
    fn ignores_non_bin_and_other_boards() {
        let assets = vec![GitHubAsset {
            name: "pico_fido_esp32s3-8.4.zip".into(),
            browser_download_url: "zip".into(),
            size: 1,
            digest: None,
        }];
        assert!(pick_esp32s3_asset(&assets).is_none());
    }
}
