/**
 * Zero-dependency, XSS-safe Markdown parser tailored for personal essays and stories.
 * Supports:
 * - Optional YAML frontmatter stripping
 * - Headings (# through ####)
 * - Fenced code blocks (```)
 * - Blockquotes (>)
 * - Unordered (- / *) and ordered (1.) lists
 * - Horizontal rules (--- / ***)
 * - Paragraphs & line breaks
 * - Inline code, images, links, bold, italic, strikethrough
 */
(function (global) {
  "use strict";

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function sanitizeUrl(url) {
    const trimmed = String(url || "").trim();
    if (!trimmed) return "#";
    // Allow relative URLs, anchors, http, https, mailto
    if (
      trimmed.startsWith("./") ||
      trimmed.startsWith("../") ||
      trimmed.startsWith("/") ||
      trimmed.startsWith("#") ||
      trimmed.startsWith("?")
    ) {
      return escapeHtml(trimmed);
    }
    try {
      const parsed = new URL(trimmed, window.location.origin);
      if (
        parsed.protocol === "http:" ||
        parsed.protocol === "https:" ||
        parsed.protocol === "mailto:"
      ) {
        return escapeHtml(trimmed);
      }
    } catch (_) {
      return "#";
    }
    return "#";
  }

  function parseInline(text) {
    if (!text) return "";

    // Extract inline code spans first so inner characters are not formatted
    const codeTokens = [];
    let working = String(text).replace(/`([^`\n]+)`/g, function (_, code) {
      const idx = codeTokens.length;
      codeTokens.push("<code>" + escapeHtml(code) + "</code>");
      return "\u0000CODE" + idx + "\u0000";
    });

    // Escape remaining HTML
    working = escapeHtml(working);

    // Images: ![alt](src "optional title")
    working = working.replace(
      /!\[([^\]]*)\]\(([^)\s]+)(?:\s+&quot;([^&]*)&quot;)?\)/g,
      function (_, alt, rawUrl, title) {
        const src = sanitizeUrl(rawUrl.replace(/&amp;/g, "&"));
        const titleAttr = title ? ' title="' + title + '"' : "";
        return '<img src="' + src + '" alt="' + alt + '" loading="lazy"' + titleAttr + " />";
      }
    );

    // Links: [label](url "optional title")
    working = working.replace(
      /\[([^\]]+)\]\(([^)\s]+)(?:\s+&quot;([^&]*)&quot;)?\)/g,
      function (_, label, rawUrl, title) {
        const href = sanitizeUrl(rawUrl.replace(/&amp;/g, "&"));
        const isExternal = /^https?:\/\//i.test(href);
        const extAttrs = isExternal ? ' target="_blank" rel="noopener noreferrer"' : "";
        const titleAttr = title ? ' title="' + title + '"' : "";
        return '<a href="' + href + '"' + titleAttr + extAttrs + ">" + label + "</a>";
      }
    );

    // Bold + Italic: ***text***
    working = working.replace(/\*\*\*([^\n*]+)\*\*\*/g, "<strong><em>$1</em></strong>");

    // Bold: **text** or __text__
    working = working.replace(/\*\*([^\n*]+)\*\*/g, "<strong>$1</strong>");
    working = working.replace(/__([^\n_]+)__/g, "<strong>$1</strong>");

    // Italic: *text* or _text_
    working = working.replace(/\*([^\n*]+)\*/g, "<em>$1</em>");
    working = working.replace(/(^|[\s(])_([^\n_]+)_(?=[\s).,!?:;]|$)/g, "$1<em>$2</em>");

    // Strikethrough: ~~text~~
    working = working.replace(/~~([^\n~]+)~~/g, "<del>$1</del>");

    // Restore inline code spans
    working = working.replace(/\u0000CODE(\d+)\u0000/g, function (_, idx) {
      return codeTokens[Number(idx)] || "";
    });

    return working;
  }

  function stripFrontmatter(markdown) {
    const normalized = String(markdown || "").replace(/\r\n/g, "\n");
    if (normalized.startsWith("---\n")) {
      const endIdx = normalized.indexOf("\n---\n", 4);
      if (endIdx !== -1) {
        return normalized.slice(endIdx + 5);
      }
    }
    return normalized;
  }

  function renderMarkdown(rawMarkdown, options) {
    const opts = options || {};
    const source = stripFrontmatter(rawMarkdown);
    const lines = source.split("\n");
    const html = [];

    let i = 0;
    let skippedLeadingH1 = false;

    while (i < lines.length) {
      const line = lines[i];
      const trimmed = line.trim();

      // Blank line
      if (!trimmed) {
        i++;
        continue;
      }

      // Fenced code block ```
      if (trimmed.startsWith("```")) {
        const lang = trimmed.slice(3).trim();
        const codeLines = [];
        i++;
        while (i < lines.length && !lines[i].trim().startsWith("```")) {
          codeLines.push(lines[i]);
          i++;
        }
        if (i < lines.length) i++; // skip closing ```
        const langAttr = lang ? ' class="language-' + escapeHtml(lang) + '"' : "";
        html.push(
          "<pre><code" + langAttr + ">" + escapeHtml(codeLines.join("\n")) + "</code></pre>"
        );
        continue;
      }

      // Horizontal rule
      if (/^(?:---|\*\*\*|___)\s*$/.test(trimmed)) {
        html.push("<hr />");
        i++;
        continue;
      }

      // Heading (# to ####)
      const headingMatch = line.match(/^\s*(#{1,4})\s+(.+?)\s*$/);
      if (headingMatch) {
        const level = headingMatch[1].length;
        const content = headingMatch[2];
        // Optionally skip the very first H1 if the reader header already displays the title
        if (level === 1 && opts.skipLeadingH1 && !skippedLeadingH1 && html.length === 0) {
          skippedLeadingH1 = true;
          i++;
          continue;
        }
        html.push("<h" + level + ">" + parseInline(content) + "</h" + level + ">");
        i++;
        continue;
      }

      // Blockquote
      if (trimmed.startsWith(">")) {
        const quoteLines = [];
        while (i < lines.length && lines[i].trim().startsWith(">")) {
          quoteLines.push(lines[i].replace(/^\s*>\s?/, ""));
          i++;
        }
        const innerParagraphs = quoteLines
          .join("\n")
          .split(/\n{2,}/)
          .map(function (p) {
            return "<p>" + parseInline(p.trim().replace(/\n/g, "<br />")) + "</p>";
          })
          .join("");
        html.push("<blockquote>" + innerParagraphs + "</blockquote>");
        continue;
      }

      // Unordered list (- or *)
      if (/^\s*[-*]\s+/.test(line)) {
        const items = [];
        while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
          items.push("<li>" + parseInline(lines[i].replace(/^\s*[-*]\s+/, "").trim()) + "</li>");
          i++;
        }
        html.push("<ul>" + items.join("") + "</ul>");
        continue;
      }

      // Ordered list (1. 2. etc.)
      if (/^\s*\d+\.\s+/.test(line)) {
        const items = [];
        while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
          items.push("<li>" + parseInline(lines[i].replace(/^\s*\d+\.\s+/, "").trim()) + "</li>");
          i++;
        }
        html.push("<ol>" + items.join("") + "</ol>");
        continue;
      }

      // Default: Paragraph (collect consecutive non-special lines)
      const paraLines = [];
      while (
        i < lines.length &&
        lines[i].trim() !== "" &&
        !lines[i].trim().startsWith("```") &&
        !lines[i].trim().startsWith(">") &&
        !/^\s*(#{1,4})\s+/.test(lines[i]) &&
        !/^(?:---|\*\*\*|___)\s*$/.test(lines[i].trim()) &&
        !/^\s*[-*]\s+/.test(lines[i]) &&
        !/^\s*\d+\.\s+/.test(lines[i])
      ) {
        paraLines.push(lines[i].trim());
        i++;
      }

      if (paraLines.length > 0) {
        html.push("<p>" + parseInline(paraLines.join(" ")) + "</p>");
      }
    }

    return html.join("\n");
  }

  function estimateReadingMinutes(markdownText) {
    const clean = stripFrontmatter(markdownText)
      .replace(/```[\s\S]*?```/g, " ")
      .replace(/[#>*_`~\[\]()!-]/g, " ")
      .trim();
    if (!clean) return 1;
    const words = clean.split(/\s+/).length;
    return Math.max(1, Math.round(words / 200));
  }

  global.MarkdownRenderer = {
    render: renderMarkdown,
    escapeHtml: escapeHtml,
    estimateReadingMinutes: estimateReadingMinutes
  };
})(window);
