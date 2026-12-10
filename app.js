(function () {
  "use strict";

  const SITE_NAME = "Starvius";
  const DEFAULT_TITLE = SITE_NAME + " — Personal Stories";

  const appContainer = document.getElementById("app");
  const progressEl = document.getElementById("reading-progress");
  const homeLinkEl = document.getElementById("site-home-link");
  const backToTopEl = document.getElementById("back-to-top");

  let cachedPosts = null;
  let isReaderActive = false;

  function formatDate(isoDate) {
    if (!isoDate) return "";
    const parts = String(isoDate).split("-").map(Number);
    if (parts.length === 3 && !parts.some(isNaN)) {
      const date = new Date(parts[0], parts[1] - 1, parts[2]);
      return date.toLocaleDateString("en-US", {
        year: "numeric",
        month: "long",
        day: "numeric"
      });
    }
    return String(isoDate);
  }

  function sanitizeSlug(rawSlug) {
    if (!rawSlug) return "";
    const clean = String(rawSlug).trim();
    return /^[a-zA-Z0-9_-]+$/.test(clean) ? clean : "";
  }

  function getPostSlugFromUrl() {
    const params = new URLSearchParams(window.location.search);
    return sanitizeSlug(params.get("post"));
  }

  async function loadPostsManifest() {
    if (cachedPosts) return cachedPosts;
    const response = await fetch("./posts/index.json");
    if (!response.ok) {
      throw new Error("Could not load posts/index.json (" + response.status + ")");
    }
    const list = await response.json();
    const sorted = Array.isArray(list)
      ? list.slice().sort(function (a, b) {
          return String(b.date || "").localeCompare(String(a.date || ""));
        })
      : [];
    cachedPosts = sorted;
    return cachedPosts;
  }

  function updateReadingProgress() {
    if (!progressEl) return;
    if (!isReaderActive) {
      progressEl.classList.remove("is-active");
      progressEl.style.transform = "scaleX(0)";
      return;
    }

    progressEl.classList.add("is-active");
    const scrollTop = window.scrollY || document.documentElement.scrollTop;
    const docHeight =
      document.documentElement.scrollHeight - document.documentElement.clientHeight;
    const ratio = docHeight > 0 ? Math.min(1, Math.max(0, scrollTop / docHeight)) : 1;
    progressEl.style.transform = "scaleX(" + ratio.toFixed(4) + ")";
  }

  function renderHomeView(posts) {
    isReaderActive = false;
    updateReadingProgress();
    document.title = DEFAULT_TITLE;

    const escape = window.MarkdownRenderer.escapeHtml;

    if (!posts || posts.length === 0) {
      appContainer.innerHTML =
        '<div class="notice-box">' +
        "<h2>No stories yet</h2>" +
        "<p>Add a Markdown file inside <code>posts/</code> and list it in <code>posts/index.json</code> to publish your first story.</p>" +
        "</div>";
      return;
    }

    const itemsHtml = posts
      .map(function (post) {
        const slug = sanitizeSlug(post.slug);
        const title = escape(post.title || "Untitled Story");
        const dateLabel = escape(formatDate(post.date));
        const excerpt = escape(post.excerpt || "");
        const readTime = post.readingTime ? escape(post.readingTime) : "";

        return (
          '<li class="story-item">' +
          '<a class="story-card" href="?post=' +
          encodeURIComponent(slug) +
          '" data-slug="' +
          escape(slug) +
          '">' +
          '<div class="story-meta">' +
          '<time datetime="' +
          escape(post.date || "") +
          '">' +
          dateLabel +
          "</time>" +
          (readTime
            ? '<span class="story-meta-dot" aria-hidden="true"></span><span>' +
              readTime +
              "</span>"
            : "") +
          "</div>" +
          '<h2 class="story-title">' +
          title +
          "</h2>" +
          (excerpt ? '<p class="story-excerpt">' + excerpt + "</p>" : "") +
          '<span class="story-read-prompt">Read story <span aria-hidden="true">→</span></span>' +
          "</a>" +
          "</li>"
        );
      })
      .join("");

    const countText = posts.length === 1 ? "1 story" : posts.length + " stories";

    appContainer.innerHTML =
      '<section aria-labelledby="stories-heading">' +
      '<div class="stories-section-header">' +
      '<h1 id="stories-heading" class="stories-heading">Stories &amp; Entries</h1>' +
      '<span class="stories-count">' +
      escape(countText) +
      "</span>" +
      "</div>" +
      '<ul class="story-list">' +
      itemsHtml +
      "</ul>" +
      "</section>";
  }

  function renderNotFoundView(message) {
    isReaderActive = false;
    updateReadingProgress();
    document.title = "Story Not Found — " + SITE_NAME;

    const escape = window.MarkdownRenderer.escapeHtml;

    appContainer.innerHTML =
      '<div class="article-nav-top">' +
      '<a href="./" class="back-link" data-nav="home">← All stories</a>' +
      "</div>" +
      '<div class="notice-box">' +
      "<h2>Story not found</h2>" +
      "<p>" +
      escape(
        message || "The story you were looking for could not be found or may have been moved."
      ) +
      "</p>" +
      '<a href="./" class="back-link" data-nav="home">Return to stories</a>' +
      "</div>";
  }

  async function renderArticleView(slug, posts) {
    const escape = window.MarkdownRenderer.escapeHtml;
    const postIndex = posts.findIndex(function (p) {
      return p.slug === slug;
    });
    const postMeta = postIndex !== -1 ? posts[postIndex] : null;

    if (!postMeta) {
      renderNotFoundView('We couldn\'t find a story with the address "' + slug + '".');
      return;
    }

    appContainer.innerHTML = '<div class="loading-state">Opening story…</div>';

    try {
      const response = await fetch("./posts/" + encodeURIComponent(slug) + ".md");
      if (!response.ok) {
        throw new Error("Markdown file not found (" + response.status + ")");
      }
      const markdownText = await response.text();
      const minutes = window.MarkdownRenderer.estimateReadingMinutes(markdownText);
      const renderedHtml = window.MarkdownRenderer.render(markdownText, {
        skipLeadingH1: true
      });

      document.title = (postMeta.title || "Story") + " — " + SITE_NAME;

      // Determine adjacent stories (newer / older)
      const newerPost = postIndex > 0 ? posts[postIndex - 1] : null;
      const olderPost =
        postIndex >= 0 && postIndex < posts.length - 1 ? posts[postIndex + 1] : null;

      let pagerHtml = "";
      if (newerPost || olderPost) {
        pagerHtml =
          '<nav class="article-pager" aria-label="More stories">' +
          (olderPost
            ? '<a class="pager-link" href="?post=' +
              encodeURIComponent(olderPost.slug) +
              '" data-slug="' +
              escape(olderPost.slug) +
              '">' +
              '<span class="pager-label">← Older story</span>' +
              '<span class="pager-title">' +
              escape(olderPost.title) +
              "</span>" +
              "</a>"
            : "") +
          (newerPost
            ? '<a class="pager-link" href="?post=' +
              encodeURIComponent(newerPost.slug) +
              '" data-slug="' +
              escape(newerPost.slug) +
              '">' +
              '<span class="pager-label">Newer story →</span>' +
              '<span class="pager-title">' +
              escape(newerPost.title) +
              "</span>" +
              "</a>"
            : "") +
          "</nav>";
      }

      appContainer.innerHTML =
        '<article class="article-reader">' +
        '<div class="article-nav-top">' +
        '<a href="./" class="back-link" data-nav="home">← All stories</a>' +
        "</div>" +
        '<header class="article-header">' +
        '<div class="article-meta">' +
        '<time class="article-date-pill" datetime="' +
        escape(postMeta.date || "") +
        '">' +
        escape(formatDate(postMeta.date)) +
        "</time>" +
        '<span class="story-meta-dot" aria-hidden="true"></span>' +
        "<span>" +
        minutes +
        " min read</span>" +
        "</div>" +
        '<h1 class="article-title">' +
        escape(postMeta.title || "Untitled Story") +
        "</h1>" +
        (postMeta.excerpt
          ? '<p class="article-subtitle">' + escape(postMeta.excerpt) + "</p>"
          : "") +
        "</header>" +
        '<div class="prose">' +
        renderedHtml +
        "</div>" +
        '<div class="article-end-mark" aria-hidden="true">' +
        '<span class="article-end-dots"><span></span><span></span><span></span></span>' +
        "<span>End of entry</span>" +
        "</div>" +
        pagerHtml +
        "</article>";

      isReaderActive = true;
      updateReadingProgress();
    } catch (err) {
      renderNotFoundView("Could not load the Markdown file for this story.");
    }
  }

  async function router(options) {
    const opts = options || {};
    try {
      const posts = await loadPostsManifest();
      const rawQueryPost = new URLSearchParams(window.location.search).get("post");

      if (rawQueryPost !== null) {
        const cleanSlug = sanitizeSlug(rawQueryPost);
        if (!cleanSlug) {
          renderNotFoundView("That story address looks invalid.");
        } else {
          await renderArticleView(cleanSlug, posts);
        }
      } else {
        renderHomeView(posts);
      }

      if (opts.scrollToTop) {
        window.scrollTo({ top: 0, behavior: "instant" });
      }
    } catch (err) {
      isReaderActive = false;
      updateReadingProgress();
      appContainer.innerHTML =
        '<div class="notice-box">' +
        "<h2>Unable to load stories</h2>" +
        "<p>If you opened <code>index.html</code> directly as a file, run a local static server (or view it on GitHub Pages) so the browser can load <code>posts/index.json</code>.</p>" +
        "</div>";
    }
  }

  function navigateTo(url) {
    window.history.pushState({}, "", url);
    router({ scrollToTop: true });
  }

  // Intercept internal story/home links for instant navigation
  document.addEventListener("click", function (event) {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }

    const link = event.target.closest("a");
    if (!link) return;

    const slug = link.getAttribute("data-slug");
    if (slug) {
      event.preventDefault();
      navigateTo("?post=" + encodeURIComponent(slug));
      return;
    }

    if (link.getAttribute("data-nav") === "home" || link === homeLinkEl) {
      event.preventDefault();
      navigateTo(window.location.pathname);
    }
  });

  if (backToTopEl) {
    backToTopEl.addEventListener("click", function (event) {
      event.preventDefault();
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
  }

  window.addEventListener("popstate", function () {
    router({ scrollToTop: false });
  });

  window.addEventListener("scroll", updateReadingProgress, { passive: true });
  window.addEventListener("resize", updateReadingProgress, { passive: true });

  // Initial route
  router({ scrollToTop: false });
})();
