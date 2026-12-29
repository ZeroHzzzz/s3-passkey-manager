/// Hardware-specific facts for the supported pico-fido ESP32-S3 board.
///
/// Keep every USB ID, flash size, and partition offset here. udev rules and the
/// documentation are checked against this profile by CI.
#[derive(Debug, Clone, Copy)]
pub struct BoardProfile {
    pub fido_vid: u16,
    pub fido_pid: u16,
    /// Older pico-fido builds used the FIDO test VID/PID pair.
    pub legacy_fido_vid: u16,
    pub legacy_fido_pid: u16,
    pub dfu_vid: u16,
    pub dfu_pid: u16,
    pub flash_size: u32,
    pub partition_table_offset: u32,
    pub partition_table_sector_size: u32,
    pub app_offset: u32,
    pub credential_partition: &'static str,
}

pub const BOARD: BoardProfile = BoardProfile {
    fido_vid: 0x2E8A,
    fido_pid: 0x10FE,
    legacy_fido_vid: 0xFEFF,
    legacy_fido_pid: 0xFCFD,
    dfu_vid: 0x303A,
    dfu_pid: 0x1001,
    flash_size: 4 * 1024 * 1024,
    partition_table_offset: 0x8000,
    partition_table_sector_size: 0x1000,
    app_offset: 0x20_000,
    credential_partition: "part0",
};

impl BoardProfile {
    pub fn is_fido(&self, vid: u16, pid: u16) -> bool {
        (vid, pid) == (self.fido_vid, self.fido_pid)
            || (vid, pid) == (self.legacy_fido_vid, self.legacy_fido_pid)
    }

    pub fn is_dfu(&self, vid: u16, pid: u16) -> bool {
        (vid, pid) == (self.dfu_vid, self.dfu_pid)
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn udev_rule_contains_the_primary_fido_identity() {
        let rules = include_str!("../../../udev/99-picokey.rules");
        assert!(rules.contains("2e8a"));
        assert!(rules.contains("10fe"));
        assert!(rules.contains("303a"));
        assert!(rules.contains("1001"));
    }
}
