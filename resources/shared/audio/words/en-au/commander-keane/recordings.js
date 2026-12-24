// Shared by the reader, word practice, and the offline pack builder.
(() => {
  const root = "./resources/shared/audio/words/en-au/commander-keane/";
  const recordings = new Set([
    "ball", "butterfly", "cap", "cat", "chip", "doll",
    "duck", "listen", "look here", "mum", "park", "pig",
    "rabbit", "right", "robot", "sam", "say cheese", "super",
    "thank you", "to the moon", "unit", "wet"
  ]);
  const vocabulary = Object.keys(window).filter(key => /^ENGLISH_(?:VOCABULARY_\d+|UNIT_\d+|OTHER)$/.test(key))
    .map(key => window[key])
    .flatMap(data => Array.isArray(data) ? data : data.words || []);
  const vocabularyPhrases = new Set(vocabulary.map(item => item.text.trim().toLowerCase()));
  const longest = Math.max(...Array.from(recordings, term => term.split(" ").length));
  const path = term => root + term.replace(/ /g, "_") + "-v1.m4a";

  window.recordedEnglishPaths = (text, id) => {
    if (!text || id?.includes("-sound-")) return null;
    const phrase = text.toLowerCase().replace(/[’‘]/g, "'")
      .replace(/[.,!?:;…“”"()]/g, " ").trim().replace(/\s+/g, " ");
    if (recordings.has(phrase)) return [path(phrase)];
    // Only explicitly listed vocabulary phrases may use component recordings.
    // Reader dialogue and instructions require a recording of the whole text.
    if (!vocabularyPhrases.has(text.trim().toLowerCase())) return null;
    const words = phrase.split(" ");
    // Work backwards so a shorter clip can still complete the phrase when
    // the longest matching prefix would leave a word without a recording.
    const tails = new Map([[words.length, []]]);
    for (let start = words.length - 1; start >= 0; start--) {
      for (let end = Math.min(start + longest, words.length); end > start; end--) {
        const term = words.slice(start, end).join(" ");
        if (recordings.has(term) && tails.has(end)) {
          tails.set(start, [path(term), ...tails.get(end)]);
          break;
        }
      }
    }
    return tails.get(0) || null;
  };
})();
