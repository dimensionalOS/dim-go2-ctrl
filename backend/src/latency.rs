// Control latency: how long from a press on the page to the dog's odometry moving. A probe starts each time the drive
// goes from still to moving and times each hop: the page's press → this server got the move → the first sport Move sent
// → the dog's own speed (rt/lf/sportmodestate, so only while it streams: recording) reaches 10% and 90% of the
// commanded speed (the usual rise-time marks). Letting go times the way down: the stop sent → the speed under 10% of
// what it was going. Each finished probe is a "latency:" line in go2-ctrl.log and a {"type":"latency"} event (so
// recordings' /logs carry it); the last RING are at GET api/drive/latency with each hop's median.
//
// The page's press time is its Date.now(): only comparable when the page runs on this computer (a deck's own screen).

use std::collections::VecDeque;
use std::sync::Mutex;

use serde_json::{json, Value};

use crate::app::now_ms;

const RING: usize = 100;
/// the rise-time marks, as fractions of the commanded speed
const ONSET: f64 = 0.1;
const RISE: f64 = 0.9;

#[derive(Clone, Debug, Default)]
struct Probe {
    kind: &'static str,
    /// commanded: m/s for walking, rad/s for a turn in place (whichever this probe watches)
    target: f64,
    turn: bool,
    pressed_ms: Option<u64>,
    server_ms: u64,
    sent_ms: Option<u64>,
    onset_ms: Option<u64>,
    rise_ms: Option<u64>,
    /// odometry messages seen while this probe ran (none: the dog isn't streaming its speed)
    odom: u32,
}

impl Probe {
    fn json(&self) -> Value {
        let after = |from: Option<u64>, to: Option<u64>| match (from, to) {
            (Some(from), Some(to)) if to >= from => json!(to - from),
            _ => Value::Null,
        };
        json!({
            "kind": self.kind, "at": self.server_ms, "target": self.target, "units": if self.turn { "rad/s" } else { "m/s" },
            "pageToServerMs": after(self.pressed_ms, Some(self.server_ms)),
            "serverToSentMs": after(Some(self.server_ms), self.sent_ms),
            "sentToOnsetMs": after(self.sent_ms, self.onset_ms),
            "sentToRiseMs": after(self.sent_ms, self.rise_ms),
            "pressToOnsetMs": after(self.pressed_ms.or(Some(self.server_ms)), self.onset_ms),
            "odomMessages": self.odom,
        })
    }
}

#[derive(Default)]
struct Latency {
    active: Option<Probe>,
    finished: Vec<Probe>,
    ring: VecDeque<Value>,
}

static LATENCY: Mutex<Latency> = Mutex::new(Latency { active: None, finished: Vec::new(), ring: VecDeque::new() });

impl Latency {
    fn finish(&mut self) {
        if let Some(probe) = self.active.take() {
            self.finished.push(probe);
        }
    }

    fn start(&mut self, pressed_ms: Option<u64>, velocity: (f64, f64, f64), now: u64) {
        let (x, y, z) = velocity;
        let linear = x.hypot(y);
        let turn = linear == 0.0;
        self.finish();
        self.active = Some(Probe {
            kind: "move",
            target: if turn { z.abs() } else { linear },
            turn,
            pressed_ms,
            server_ms: now,
            ..Default::default()
        });
    }

    fn sent(&mut self, now: u64) {
        if let Some(probe) = self.active.as_mut().filter(|p| p.sent_ms.is_none()) {
            probe.sent_ms = Some(now);
        }
    }

    fn stop(&mut self, speed: f64, yaw_speed: f64, now: u64) {
        let Some(moving) = self.active.as_ref().filter(|p| p.kind == "move").cloned() else { return };
        self.finish();
        self.active = Some(Probe {
            kind: "stop",
            target: if moving.turn { yaw_speed.abs() } else { speed },
            turn: moving.turn,
            server_ms: now,
            sent_ms: Some(now),
            ..Default::default()
        });
    }

    fn odom(&mut self, speed: f64, yaw_speed: f64, now: u64) {
        let Some(probe) = self.active.as_mut() else { return };
        probe.odom += 1;
        if probe.sent_ms.is_none() || probe.target <= 0.0 {
            return;
        }
        let fraction = if probe.turn { yaw_speed.abs() } else { speed } / probe.target;
        // the way up: 10% then 90% of the commanded speed; the way down: under 90% (slowing) then under 10%
        let (onset, risen) =
            if probe.kind == "move" { (fraction >= ONSET, fraction >= RISE) } else { (fraction <= RISE, fraction <= ONSET) };
        if onset && probe.onset_ms.is_none() {
            probe.onset_ms = Some(now);
        }
        if risen && probe.rise_ms.is_none() {
            probe.rise_ms = Some(now);
            if probe.kind == "stop" {
                self.finish();
            }
        }
    }

    fn take_finished(&mut self) -> Vec<Value> {
        let finished: Vec<Value> = std::mem::take(&mut self.finished).iter().map(Probe::json).collect();
        for probe in &finished {
            if self.ring.len() == RING {
                self.ring.pop_front();
            }
            self.ring.push_back(probe.clone());
        }
        finished
    }

    fn report(&self) -> Value {
        let hops = ["pageToServerMs", "serverToSentMs", "sentToOnsetMs", "sentToRiseMs", "pressToOnsetMs"];
        let medians = |kind: &str| {
            let probes: Vec<&Value> = self.ring.iter().filter(|p| p["kind"] == kind).collect();
            let mut out = json!({ "count": probes.len() });
            for hop in hops {
                out[hop] = median(probes.iter().filter_map(|p| p[hop].as_u64()).collect());
            }
            out
        };
        json!({
            "move": medians("move"),
            "stop": medians("stop"),
            "probes": self.ring.iter().rev().cloned().collect::<Vec<_>>(),
            "active": self.active.as_ref().map(Probe::json),
            "note": "sent→10% / sent→90%: the dog's own speed (rt/lf/sportmodestate, streamed while recording) reaching that share of the commanded speed; page→server only counts when the page runs on this computer",
        })
    }
}

/// The drive went from still to moving at this velocity (m/s forward, m/s left, rad/s turning).
pub fn start(pressed_ms: Option<u64>, velocity: (f64, f64, f64)) {
    LATENCY.lock().unwrap().start(pressed_ms, velocity, now_ms());
}

/// A sport Move went to the dog: the first one after start is the probe's.
pub fn sent() {
    LATENCY.lock().unwrap().sent(now_ms());
}

/// The drive stopped: the move's probe is done, and the way down starts (from the speed it was going).
pub fn stop(speed: f64, yaw_speed: f64) {
    LATENCY.lock().unwrap().stop(speed, yaw_speed, now_ms());
}

/// The dog's speed (rt/lf/sportmodestate): m/s over the ground, rad/s yaw.
pub fn odom(speed: f64, yaw_speed: f64) {
    LATENCY.lock().unwrap().odom(speed, yaw_speed, now_ms());
}

/// Probes finished since the last call (the drive's ticker logs and publishes them), each also kept in the ring.
pub fn take_finished() -> Vec<Value> {
    LATENCY.lock().unwrap().take_finished()
}

/// GET api/drive/latency: the last probes, and each hop's median for moves and for stops.
pub fn report() -> Value {
    LATENCY.lock().unwrap().report()
}

/// One line for go2-ctrl.log.
pub fn describe(probe: &Value) -> String {
    let ms = |key: &str| probe[key].as_u64().map(|v| format!("{v} ms")).unwrap_or_else(|| "-".into());
    format!(
        "latency: {} {:.2} {}: page→server {}, server→sent {}, sent→{} {}, sent→{} {} ({} odom msgs)",
        probe["kind"].as_str().unwrap_or(""),
        probe["target"].as_f64().unwrap_or(0.0),
        probe["units"].as_str().unwrap_or(""),
        ms("pageToServerMs"),
        ms("serverToSentMs"),
        if probe["kind"] == "stop" { "slowing" } else { "10%" },
        ms("sentToOnsetMs"),
        if probe["kind"] == "stop" { "under 10%" } else { "90%" },
        ms("sentToRiseMs"),
        probe["odomMessages"],
    )
}

fn median(mut values: Vec<u64>) -> Value {
    if values.is_empty() {
        return Value::Null;
    }
    values.sort_unstable();
    json!(values[values.len() / 2])
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn times_a_move_and_its_stop() {
        let mut l = Latency::default();
        l.start(Some(970), (0.5, 0.0, 0.0), 1000);
        l.odom(0.0, 0.0, 1010); // before anything was sent: not the dog answering yet
        l.sent(1100);
        l.odom(0.02, 0.0, 1200);
        l.odom(0.1, 0.0, 1300); // 20%: onset
        assert!(l.take_finished().is_empty());
        l.odom(0.47, 0.0, 1600); // 94%: risen
        l.stop(0.47, 0.0, 2000);
        l.odom(0.3, 0.0, 2150); // slowing
        l.odom(0.02, 0.0, 2400); // under 10%: stopped
        let done = l.take_finished();
        assert_eq!(done.len(), 2, "{done:?}");
        assert_eq!(done[0]["kind"], "move");
        assert_eq!(done[0]["pageToServerMs"], 30);
        assert_eq!(done[0]["serverToSentMs"], 100);
        assert_eq!(done[0]["sentToOnsetMs"], 200);
        assert_eq!(done[0]["sentToRiseMs"], 500);
        assert_eq!(done[0]["pressToOnsetMs"], 330);
        assert_eq!(done[0]["odomMessages"], 4);
        assert_eq!(done[1]["kind"], "stop");
        assert_eq!(done[1]["sentToOnsetMs"], 150);
        assert_eq!(done[1]["sentToRiseMs"], 400);
        let report = l.report();
        assert_eq!(report["move"]["count"], 1);
        assert_eq!(report["move"]["sentToOnsetMs"], 200);
        assert_eq!(report["stop"]["count"], 1);
        assert!(describe(&done[0]).starts_with("latency: move 0.50 m/s: page→server 30 ms"), "{}", describe(&done[0]));
    }

    #[test]
    fn a_turn_in_place_watches_yaw() {
        let mut l = Latency::default();
        l.start(None, (0.0, 0.0, -1.5), 1000);
        l.sent(1050);
        l.odom(0.0, -1.4, 1300);
        l.stop(0.0, -1.4, 1500);
        let done = l.take_finished();
        assert_eq!(done[0]["units"], "rad/s");
        assert_eq!(done[0]["sentToRiseMs"], 250);
        // no press time from the page: that hop is unknown, press→10% counts from the server
        assert!(done[0]["pageToServerMs"].is_null());
        assert_eq!(done[0]["pressToOnsetMs"], 300);
    }

    #[test]
    fn a_move_the_dog_never_follows_still_finishes_on_stop() {
        let mut l = Latency::default();
        l.start(None, (0.5, 0.0, 0.0), 1000);
        l.sent(1100);
        l.stop(0.0, 0.0, 1500);
        let done = l.take_finished();
        assert_eq!(done.len(), 1);
        assert!(done[0]["sentToOnsetMs"].is_null());
        assert_eq!(done[0]["odomMessages"], 0);
    }
}
