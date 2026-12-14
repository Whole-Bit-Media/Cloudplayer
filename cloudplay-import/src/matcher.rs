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

fn strip_trailing_copy_words(words: &mut Vec<&str>) {
    loop {
        let len = words.len();
        if len < 2 {
            break;
        }
        let last = words[len - 1];
        let is_digits = !last.is_empty() && last.chars().all(|c| c.is_ascii_digit());
        if is_digits {
            let rem_len: usize = words[..len - 1].iter().map(|w| w.len()).sum();
            if rem_len >= 2 {
                words.pop();
                if words.len() >= 2 && words.last() == Some(&"copy") {
                    let rem_after_copy: usize = words[..words.len() - 1].iter().map(|w| w.len()).sum();
                    if rem_after_copy >= 2 {
                        words.pop();
                    }
                }
                continue;
            }
            break;
        }
        if last == "copy" {
            let rem_len: usize = words[..len - 1].iter().map(|w| w.len()).sum();
            if rem_len >= 2 {
                words.pop();
                continue;
            }
        }
        break;
    }
}

fn clean_core(raw: &str, is_artist: bool) -> String {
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
    if is_artist {
        if words.first() == Some(&"the") {
            words.remove(0);
        }
    } else {
        strip_trailing_copy_words(&mut words);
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
    fn strips_trailing_duplicate_copy_numbers() {
        let base = match_key("Midnight City", "M83");
        for variant in [
            "Midnight City 1",
            "Midnight City 2",
            "Midnight City 12",
            "Midnight City - 1",
            "Midnight City_2",
            "Midnight City #3",
            "Midnight City (1)",
            "Midnight City (100)",
            "Midnight City 1 (2)",
            "Midnight City copy 2",
        ] {
            assert_eq!(match_key(variant, "M83"), base);
        }
        assert_eq!(match_key("1999", "Prince"), "prince::1999");
    }

    #[test]
    fn preserves_live_and_remix_versions() {
        assert_ne!(
            match_key("Teardrop (Live)", "Massive Attack"),
            match_key("Teardrop", "Massive Attack")
        );
    }
}
