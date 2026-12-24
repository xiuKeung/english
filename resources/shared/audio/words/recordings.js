// Shared by the reader, word practice, and the offline pack builder.
(() => {
  const australianRoot = "./resources/shared/audio/words/en-au/commander-keane/";
  const australianTerms = new Set([
    "ball", "butterfly", "cap", "cat", "chip", "doll",
    "duck", "listen", "look here", "mum", "park", "pig",
    "rabbit", "right", "robot", "sam", "say cheese", "super",
    "thank you", "to the moon", "unit", "wet"
  ]);
  const vocabulary = Object.keys(window).filter(key => /^ENGLISH_(?:VOCABULARY_\d+|UNIT_\d+|OTHER)$/.test(key))
    .map(key => window[key])
    .flatMap(data => Array.isArray(data) ? data : data.words || []);
  const vocabularyPhrases = new Set(vocabulary.map(item => item.text.trim().toLowerCase()));
  const americanTerms = new Set([
    "rime-am", "an", "at", "aunt", "ball", "bear", "bed", "big", "can", "cap",
    "cat", "cheese", "chick", "chicken", "chip", "cinema", "communicate", "cousin",
    "cow", "cute", "dig", "doll", "donkey", "duck", "eat", "egg",
    "family", "farms", "fat", "feel", "festival", "finish", "flowers", "fruit",
    "goat", "ham", "hat", "hear", "hen", "here", "it's", "jam",
    "kitten", "listen", "look", "make", "map", "moon", "no", "old", "pan",
    "park", "party", "pen", "pet", "pet shop", "pig", "pill", "places",
    "plane", "play", "project", "puppy", "rabbit", "red", "right", "robot",
    "see", "senses", "share", "sheep", "ship", "shop", "show", "smell",
    "sounds", "start", "story", "street", "the", "taste", "ten", "there's", "they're", "think",
    "tin", "together", "toy", "toys", "trip", "uncle", "unit", "wet",
    "with", "yes", "young", "zoo"
  ]);
  const recordings = new Map(Object.entries(window.ENGLISH_COURSE_WORD_AUDIO || {}));
  function register(terms, root) {
    for (const term of terms) recordings.set(term, root + term.replace(/ /g, "_") + "-v1.m4a");
  }
  register(australianTerms, australianRoot);
  register(americanTerms, "./resources/shared/audio/words/en-us/commons/");
  register(["jigsaw", "puzzle", "solve"], "./resources/shared/audio/words/en/commons/");
  register(["lanterns", "riddles"], "./resources/shared/audio/words/en-us/librivox/");
  const longest = Math.max(...Array.from(recordings.keys(), term => term.split(" ").length));
  const path = term => recordings.get(term);

  window.recordedEnglishPaths = (text, id, isVocabulary = false) => {
    if (!text) return null;
    const video = window.ENGLISH_VIDEO_READINGS;
    const original = video?.byId[id];
    if (original) return [original];
    const term = text.toLowerCase().trim();
    if (!id?.includes("-sound-") && video?.terms[term]) return [video.terms[term]];
    if (isVocabulary && /^-(am|an)$/.test(text)) return [path(text === "-am" ? "rime-am" : "an")];
    if (id?.includes("-sound-")) return null;
    const phrase = text.toLowerCase().replace(/[’‘]/g, "'")
      .replace(/[.,!?:;…“”"()]/g, " ").trim().replace(/\s+/g, " ");
    if (isVocabulary && phrase.includes(" ")) {
      const parts = phrase.split(" ").map(path);
      if (parts.every(Boolean)) return parts;
    }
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
