use unicode_normalization::UnicodeNormalization;

const VERSION_WORDS: &[&str] = &[
    "live",
    "remix",
    "acoustic",
    "instrumental",
    "demo",
    "karaoke",
    "unplugged",
];

pub fn fold_unicode(input: &str) -> String {
    input
        .nfd()
        .filter(|c| !unicode_normalization::char::is_combining_mark(*c))
        .collect::<String>()
        .to_lowercase()
}

fn clean_core(raw: &str, strip_the: bool) -> String {
    let folded = fold_unicode(raw);
    let mut out = String::with_capacity(folded.len());
    let mut depth = 0usize;
    for ch in folded.chars() {
        match ch {
            '(' | '[' => depth += 1,
            ')' | ']' => depth = depth.saturating_sub(1),
            _ if depth == 0 => out.push(ch),
            _ => {}
        }
    }
    let normalized: String = out
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() { c } else { ' ' })
        .collect();
    let mut words: Vec<&str> = normalized.split_whitespace().collect();
    if strip_the && words.first() == Some(&"the") {
        words.remove(0);
    }
    words.join(" ")
}

pub fn match_key(title: &str, artist: &str) -> String {
    let folded_title = fold_unicode(title);
    let mut versions: Vec<&str> = VERSION_WORDS
        .iter()
        .copied()
        .filter(|w| folded_title.contains(w))
        .collect();
    versions.sort_unstable();

    let t = clean_core(title, false);
    let a = clean_core(artist, true);
    if versions.is_empty() {
        format!("{a}::{t}")
    } else {
        format!("{a}::{t}|v:{}", versions.join(","))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn folds_accents_and_ignores_remaster() {
        assert_eq!(
            match_key("Café del Mar (2024 Remaster)", "The Energy 52"),
            match_key("Cafe del Mar", "Energy 52")
        );
    }

    #[test]
    fn preserves_live_and_remix_versions() {
        assert_ne!(
            match_key("Teardrop (Live)", "Massive Attack"),
            match_key("Teardrop", "Massive Attack")
        );
    }
}
