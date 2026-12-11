use crate::checks::bounds;
use crate::fasteners::{Fastener, blocks, contact};
use oswi_catalog::FastenerKind;
use oswi_core::ProductGraph;
use oswi_core::fabrication::Joint;
use std::collections::BTreeSet;

type Group = BTreeSet<String>;

#[derive(Debug)]
pub(crate) struct Join<'a> {
    pub moving: Vec<String>,
    pub fixed: Vec<String>,
    pub joints: Vec<&'a Joint>,
    pub slide: Option<(usize, f32)>,
    pub awkward: bool,
}

fn centre(graph: &ProductGraph, id: &str) -> [f32; 3] {
    graph.part(id).and_then(bounds).map_or([0.0; 3], |(l, h)| std::array::from_fn(|k| (l[k] + h[k]) / 2.0))
}

fn volume(graph: &ProductGraph, id: &str) -> f32 {
    graph.part(id).and_then(|p| p.resolved.as_ref()).map_or(0.0, |r| r.size.iter().product())
}

fn pull(graph: &ProductGraph, joint: &Joint, moving: &Group) -> Option<(usize, f32)> {
    let (mine, other) = if moving.contains(&joint.a) { (&joint.a, &joint.b) } else { (&joint.b, &joint.a) };
    let axis = contact(graph.part(mine)?, graph.part(other)?)?.axis;
    let sign = if centre(graph, mine)[axis] >= centre(graph, other)[axis] { 1.0 } else { -1.0 };
    Some((axis, sign))
}

fn crossing<'a>(joints: &[&'a Joint], part: &Group) -> Vec<&'a Joint> {
    joints.iter().copied().filter(|j| part.contains(&j.a) != part.contains(&j.b)).collect()
}

fn components(members: &Group, joints: &[&Joint]) -> Vec<Group> {
    let mut left = members.clone();
    let mut out = Vec::new();
    while let Some(start) = left.pop_first() {
        let mut group = Group::from([start.clone()]);
        let mut queue = vec![start];
        while let Some(id) = queue.pop() {
            for joint in joints {
                let next = if joint.a == id { &joint.b } else if joint.b == id { &joint.a } else { continue };
                if left.remove(next) {
                    group.insert(next.clone());
                    queue.push(next.clone());
                }
            }
        }
        out.push(group);
    }
    out
}

struct Planner<'a> {
    graph: &'a ProductGraph,
    fasteners: &'a [Fastener],
}

impl<'a> Planner<'a> {
    fn kind(&self, joint: &Joint) -> Option<FastenerKind> {
        self.fasteners.iter().find(|f| f.joint == joint.id).map(|f| f.kind)
    }

    fn slide(&self, cut: &[&Joint], moving: &Group) -> Result<Option<(usize, f32)>, ()> {
        let mut direction = None;
        for joint in cut.iter().filter(|j| self.kind(j) == Some(FastenerKind::Dowel)) {
            let Some(found) = pull(self.graph, joint, moving) else { continue };
            if direction.is_some_and(|d| d != found) {
                return Err(());
            }
            direction = Some(found);
        }
        Ok(direction)
    }

    fn reachable(&self, cut: &[&Joint], present: &Group) -> bool {
        self.fasteners
            .iter()
            .filter(|f| f.kind != FastenerKind::Dowel && cut.iter().any(|j| j.id == f.joint))
            .all(|f| {
                present
                    .iter()
                    .filter(|id| **id != f.through && **id != f.into)
                    .filter_map(|id| self.graph.part(id))
                    .all(|p| !blocks(p, f))
            })
    }

    fn candidates(&self, members: &Group, joints: &[&'a Joint]) -> Vec<Group> {
        let mut out: Vec<Group> = members.iter().map(|id| Group::from([id.clone()])).collect();
        let screw = |j: &Joint| matches!(self.kind(j), Some(FastenerKind::Screw | FastenerKind::Bolt));
        let along = |j: &Joint, axis: usize| {
            self.kind(j) == Some(FastenerKind::Dowel) && pull(self.graph, j, &Group::from([j.a.clone()])).is_some_and(|p| p.0 == axis)
        };
        for axis in 0..3 {
            for cut_screws in [false, true] {
                let kept: Vec<&Joint> = joints.iter().copied().filter(|j| !along(j, axis) && !(cut_screws && screw(j))).collect();
                out.extend(components(members, &kept));
            }
        }
        let unscrewed: Vec<&Joint> = joints.iter().copied().filter(|j| !screw(j)).collect();
        out.extend(components(members, &unscrewed));
        out
    }

    fn split(&self, members: &Group, joints: &[&'a Joint], strict: bool) -> Option<(Group, Group, Option<(usize, f32)>)> {
        let mut best: Option<(usize, f32, Group, Group, Option<(usize, f32)>)> = None;
        for part in self.candidates(members, joints) {
            if part.is_empty() || part.len() * 2 > members.len() {
                continue;
            }
            let rest: Group = members.difference(&part).cloned().collect();
            let connected = |g: &Group| components(g, joints).len() == 1;
            if !connected(&part) || !connected(&rest) {
                continue;
            }
            let cut = crossing(joints, &part);
            let slide = self.slide(&cut, &part);
            if strict && (slide.is_err() || !self.reachable(&cut, members)) {
                continue;
            }
            let weight: f32 = part.iter().map(|id| volume(self.graph, id)).sum();
            let key = (part.len(), weight);
            if best.as_ref().is_none_or(|b| key < (b.0, b.1)) {
                best = Some((key.0, key.1, part, rest, slide.unwrap_or(None)));
            }
        }
        best.map(|b| (b.2, b.3, b.4))
    }

    fn build(&self, members: Group, joints: &[&'a Joint], out: &mut Vec<Join<'a>>) {
        if members.len() < 2 {
            return;
        }
        let inside: Vec<&Joint> = joints.iter().copied().filter(|j| members.contains(&j.a) && members.contains(&j.b)).collect();
        let (found, awkward) = match self.split(&members, &inside, true) {
            Some(found) => (Some(found), false),
            None => (self.split(&members, &inside, false), true),
        };
        let Some((part, rest, slide)) = found else { return };
        self.build(rest.clone(), &inside, out);
        self.build(part.clone(), &inside, out);
        let cut = crossing(&inside, &part);
        let (mut moving, mut fixed, mut slide) = (part, rest, slide);
        if let Some((1, sign)) = slide
            && sign < 0.0
        {
            std::mem::swap(&mut moving, &mut fixed);
            slide = Some((1, 1.0));
        }
        out.push(Join { moving: moving.into_iter().collect(), fixed: fixed.into_iter().collect(), joints: cut, slide, awkward });
    }
}

pub(crate) fn plan<'a>(graph: &'a ProductGraph, fasteners: &'a [Fastener]) -> Vec<Join<'a>> {
    let joints: Vec<&Joint> = graph.joints.iter().filter(|j| graph.part(&j.a).is_some() && graph.part(&j.b).is_some()).collect();
    let members: Group = joints.iter().flat_map(|j| [j.a.clone(), j.b.clone()]).collect();
    let planner = Planner { graph, fasteners };
    let mut out = Vec::new();
    for group in components(&members, &joints) {
        planner.build(group, &joints, &mut out);
    }
    out
}
