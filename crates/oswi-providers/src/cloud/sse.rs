/// One server-sent event.
#[derive(Debug, Default)]
pub struct SseEvent {
    pub event: Option<String>,
    pub data: String,
}

/// Cuts a byte stream into server-sent events. Lines that are comments (`: ...`) are dropped.
#[derive(Default)]
pub struct SseParser {
    buf: Vec<u8>,
}

impl SseParser {
    pub fn push(&mut self, bytes: &[u8]) -> Vec<SseEvent> {
        self.buf.extend(bytes.iter().filter(|b| **b != b'\r'));
        let mut out = Vec::new();
        while let Some(end) = self.buf.windows(2).position(|w| w == b"\n\n") {
            let block: Vec<u8> = self.buf.drain(..end + 2).collect();
            let text = String::from_utf8_lossy(&block);
            let mut event = SseEvent::default();
            let mut has_data = false;
            for line in text.lines() {
                if let Some(rest) = line.strip_prefix("data:") {
                    if has_data {
                        event.data.push('\n');
                    }
                    event.data.push_str(rest.strip_prefix(' ').unwrap_or(rest));
                    has_data = true;
                } else if let Some(rest) = line.strip_prefix("event:") {
                    event.event = Some(rest.trim().to_owned());
                }
            }
            if has_data {
                out.push(event);
            }
        }
        out
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn splits_events_across_chunks_and_ignores_comments() {
        let mut p = SseParser::default();
        assert!(p.push(b": hi\n\nevent: a\ndata: {\"x\"").is_empty());
        let got = p.push(b":1}\r\n\r\ndata: [DONE]\n\n");
        assert_eq!(got.len(), 2);
        assert_eq!(got[0].event.as_deref(), Some("a"));
        assert_eq!(got[0].data, "{\"x\":1}");
        assert_eq!(got[1].data, "[DONE]");
    }
}
