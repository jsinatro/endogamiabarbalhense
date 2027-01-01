(() => {
  const article = document.querySelector(".ramo-article");
  if (!article) return;

  const input = article.querySelector("#ramo-search-input");
  const previousButton = article.querySelector("[data-ramo-search-previous]");
  const nextButton = article.querySelector("[data-ramo-search-next]");
  const clearButton = article.querySelector("[data-ramo-search-clear]");
  const counter = article.querySelector("[data-ramo-search-count]");
  if (!input || !previousButton || !nextButton || !clearButton || !counter) return;

  const debounceDelay = 140;
  const blockSelector = "p, h1, h2, h3, h4, h5, h6, li, blockquote, figcaption, dt, dd";
  let debounceTimer;
  let appliedQuery = "";
  let results = [];
  let activeIndex = -1;

  function normalize(value) {
    return Array.from(value, (character) =>
      Array.from(character.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("pt-BR"))
    ).flat();
  }

  function clearHighlights() {
    const parents = new Set();
    article.querySelectorAll("mark[data-ramo-search-result]").forEach((mark) => {
      if (mark.parentNode) parents.add(mark.parentNode);
      mark.replaceWith(document.createTextNode(mark.textContent || ""));
    });
    parents.forEach((parent) => parent.normalize());
    results = [];
    activeIndex = -1;
  }

  function updateCounter(query) {
    if (!query) {
      counter.textContent = "Digite para buscar";
    } else if (results.length === 0) {
      counter.textContent = "Nenhum resultado";
    } else {
      counter.textContent = `${activeIndex + 1} / ${results.length}`;
    }

    previousButton.disabled = results.length === 0;
    nextButton.disabled = results.length === 0;
  }

  function setActive(index, scroll = true) {
    if (results.length === 0) return;

    activeIndex = (index + results.length) % results.length;
    results.forEach((occurrence) => {
      occurrence.forEach((mark) => mark.removeAttribute("data-active"));
    });
    const activeOccurrence = results[activeIndex];
    activeOccurrence.forEach((mark) => mark.setAttribute("data-active", "true"));
    updateCounter(input.value.trim());

    if (scroll) {
      const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      activeOccurrence[0].scrollIntoView({
        behavior: reduceMotion ? "auto" : "smooth",
        block: "center"
      });
    }
  }

  function findMatches(textNodes, needle) {
    const characters = [];
    textNodes.forEach((textNode) => {
      const text = textNode.nodeValue || "";
      let offset = 0;
      for (const character of text) {
        const start = offset;
        offset += character.length;
        const folded = normalize(character);
        if (folded.length === 0 && /\p{M}/u.test(character)) {
          const previous = characters[characters.length - 1];
          if (previous && previous.node === textNode && previous.end === start) {
            previous.end = offset;
          }
        }
        folded.forEach((normalizedCharacter) => {
          characters.push({ character: normalizedCharacter, node: textNode, start, end: offset });
        });
      }
    });

    const matches = [];
    for (let index = 0; index <= characters.length - needle.length; index += 1) {
      if (needle.every((character, position) => characters[index + position].character === character)) {
        const spans = [];
        characters.slice(index, index + needle.length).forEach(({ node, start, end }) => {
          const previous = spans[spans.length - 1];
          if (previous && previous.node === node && start <= previous.end) {
            previous.end = Math.max(previous.end, end);
          } else {
            spans.push({ node, start, end });
          }
        });
        matches.push(spans);
        index += needle.length - 1;
      }
    }
    return matches;
  }

  function highlightTextNode(textNode, matches, occurrenceMarks) {
    const text = textNode.nodeValue || "";
    const fragment = document.createDocumentFragment();
    let cursor = 0;

    matches.forEach(({ start, end, occurrenceIndex }) => {
      if (start > cursor) fragment.append(document.createTextNode(text.slice(cursor, start)));
      const mark = document.createElement("mark");
      mark.setAttribute("data-ramo-search-result", "");
      mark.textContent = text.slice(start, end);
      fragment.append(mark);
      occurrenceMarks[occurrenceIndex].push(mark);
      cursor = end;
    });

    if (cursor < text.length) fragment.append(document.createTextNode(text.slice(cursor)));
    textNode.replaceWith(fragment);
  }

  function search() {
    window.clearTimeout(debounceTimer);
    clearHighlights();
    const query = input.value.trim();
    appliedQuery = query;
    const needle = normalize(query);

    if (needle.length > 0) {
      const walker = document.createTreeWalker(article, NodeFilter.SHOW_TEXT, {
        acceptNode(node) {
          const parent = node.parentElement;
          if (!parent || parent.closest("[data-ramo-search-ui], .ramo-index-mobile, script, style, noscript")) {
            return NodeFilter.FILTER_REJECT;
          }
          return NodeFilter.FILTER_ACCEPT;
        }
      });
      const groups = [];
      let node;
      while ((node = walker.nextNode())) {
        const parent = node.parentElement;
        const block = parent.closest(blockSelector) || parent;
        let group = groups[groups.length - 1];
        if (!group || group.block !== block) {
          group = { block, textNodes: [] };
          groups.push(group);
        }
        group.textNodes.push(node);
      }

      const occurrences = groups.flatMap(({ textNodes }) => findMatches(textNodes, needle));
      const occurrenceMarks = occurrences.map(() => []);
      const matchesByNode = new Map();
      occurrences.forEach((spans, occurrenceIndex) => {
        spans.forEach(({ node: textNode, start, end }) => {
          const matches = matchesByNode.get(textNode) || [];
          matches.push({ start, end, occurrenceIndex });
          matchesByNode.set(textNode, matches);
        });
      });
      matchesByNode.forEach((matches, textNode) => {
        highlightTextNode(textNode, matches, occurrenceMarks);
      });
      results = occurrenceMarks;
    }

    updateCounter(query);
    if (results.length > 0) setActive(0);
  }

  function scheduleSearch() {
    window.clearTimeout(debounceTimer);
    if (input.value.trim() === "") {
      search();
      return;
    }
    debounceTimer = window.setTimeout(search, debounceDelay);
  }

  function runPendingSearch() {
    window.clearTimeout(debounceTimer);
    if (input.value.trim() !== appliedQuery) search();
  }

  input.addEventListener("input", scheduleSearch);
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      runPendingSearch();
      setActive(activeIndex + (event.shiftKey ? -1 : 1));
    } else if (event.key === "Escape") {
      window.clearTimeout(debounceTimer);
      input.value = "";
      search();
    }
  });
  previousButton.addEventListener("click", () => {
    runPendingSearch();
    setActive(activeIndex - 1);
  });
  nextButton.addEventListener("click", () => {
    runPendingSearch();
    setActive(activeIndex + 1);
  });
  clearButton.addEventListener("click", () => {
    window.clearTimeout(debounceTimer);
    input.value = "";
    search();
    input.focus();
  });

  updateCounter("");
})();
