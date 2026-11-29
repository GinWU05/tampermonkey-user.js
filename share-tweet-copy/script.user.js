// ==UserScript==
// @name              Share Tweet Copy
// @name:zh-CN        推文复制分享
// @namespace         https://screw-hand.com/
// @version           0.5.7
// @description       Copy tweets on Twitter/X in a clean, quote-ready format for easy sharing.
// @description:zh-CN 一键复制 Twitter/X 推文为整洁、可直接引用的格式，方便分享。
// @author            GinWU
// @license           MIT
// @homepageURL       https://github.com/GinWU05/tampermonkey-user.js/tree/main/share-tweet-copy
// @supportURL        https://github.com/GinWU05/tampermonkey-user.js/issues
// @icon              https://abs.twimg.com/favicons/twitter.3.ico
// @match             https://twitter.com/*
// @match             https://x.com/*
// @grant             GM_addStyle
// @grant             GM_getValue
// @downloadURL       https://update.greasyfork.org/scripts/482936/script.user.js
// @updateURL         https://update.greasyfork.org/scripts/482936/script.meta.js
// ==/UserScript==

(function () {
  'use strict';

  const SELECTORS = {
    article:  ['article[role="article"]', 'article.flex.flex-col.gap-1'],
    userName: ['[data-testid="User-Name"]', 'article a[href^="/"] .font-bold'],
    tweetText:['div[data-testid="tweetText"]', 'div.whitespace-pre-wrap[dir="auto"]'],
    userId:   ['a[href^="/"][role="link"][tabindex="-1"]', 'article a[href^="/"] span.text-secondary']
  };

  function firstMatch(root, selectors) {
    for (const s of selectors) {
      const el = root.querySelector(s);
      if (el) return el;
    }
  }

  /**
   * Picks the node the copy button is appended to. Starts from the name row, then walks up past
   * anything that would clip the button (`overflow` other than visible) and past the author <a>,
   * so the button stays visible instead of being cut off or nested inside a link.
   * @param {Object} param - Object containing the tweet element.
   * @param {Element} param.tweetElement - The tweet element.
   * @returns {Element|undefined} The node to append the button to.
   */
  function findButtonHost({ tweetElement }) {
    const start = firstMatch(tweetElement, SELECTORS.userName);
    if (!start) return;
    let host = start;
    while (host && host !== tweetElement && (clipsOverflow(host) || host.tagName === 'A')) {
      host = host.parentElement;
    }
    return host && host !== tweetElement ? host : start;
  }

  /**
   * True when an element clips its own content (`overflow` other than visible), e.g. the
   * Tailwind `truncate` box that holds the author name on logged-out server-rendered pages.
   * @param {Element} el - Element to inspect.
   * @returns {boolean} Whether the element clips overflowing children.
   */
  function clipsOverflow(el) {
    const s = getComputedStyle(el);
    return [s.overflow, s.overflowX, s.overflowY].some(v => v && v !== 'visible');
  }

  /**
   * Change Log
   *
   * Version 0.5.7(2026-11-30)
   *  - Unify the quoted author with the rest of the output: `🔁 Quoting Name (@handle)` instead
   *    of a bare `@handle`. Falls back to whichever half exists when the name row is partial.
   *
   * Version 0.5.6(2026-11-30)
   *  - Use the emoji presentation `↩️` (U+21A9 U+FE0F) for the reply marker instead of the
   *    plain text arrow `↩`, so terminals that honour the variation selector draw it as emoji.
   *
   * Version 0.5.5(2026-11-30)
   *  - Put the reply marker at the start of the commenter's line (`↩ Name (@handle)`) instead
   *    of after the author, and stop repeating the parent author there — the parent block
   *    above already names it. Timeline replies keep the parent handle in their own block.
   *
   * Version 0.5.4(2026-11-30)
   *  - Move the "replying to" marker off the parent and onto the commenter: the parent tweet
   *    is now a plain block (author, text, permalink) and the commenter's author line carries
   *    `↩ Replying to <author>`. New {{replyTo}} placeholder for custom templates.
   *  - Trailing spaces left by an empty {{replyTo}} are stripped per line.
   *
   * Version 0.5.3(2026-11-30)
   *  - Correct the block order to mirror the page: on a reply page the parent tweet comes
   *    first and the focused tweet below it; on a quote page the quoting tweet comes first
   *    and the quoted card below it. The main tweet stays one atomic block
   *    (author -> text -> media -> permalink) so nothing is wedged inside it.
   *
   * Version 0.5.2(2026-11-30)
   *  - Rework the copy order to match the simplified web layout: the quoted tweet sits above
   *    the main tweet, the reply/parent context sits below it, and each block keeps its own
   *    author, text and permalink together instead of being split by another block.
   *  - Drop the leading/trailing blank lines an empty {{quote}} or {{reply}} used to leave.
   *  - Fix the copy button being invisible on logged-out pages: it was appended inside a
   *    Tailwind `truncate` box (overflow: hidden) as a nested child of the author <a>, and the
   *    absolute /status/ offset threw it off-screen. SSR now inserts it into a non-clipping
   *    ancestor and keeps it in normal flow.
   *
   * Version 0.5.1(2026-11-30)
   *  - Count media by type: photos, videos and GIFs are now reported separately
   *    ("📷 2 photos · 🎬 1 video · 🎞️ 1 GIF") instead of all being merged into "N media".
   *  - Fix video/GIF tweets being counted as photos: a player also renders a poster `tweetPhoto`,
   *    so the poster frames are subtracted from the photo count.
   *  - Detect GIFs by the player's "GIF" badge, not by the (translated) aria-label.
   *  - /status/ button offset moved into a `.copy-tweet-button--focused-tweet` style instead of
   *    being written as an inline style, and a dead local flag was removed.
   *
   * Version 0.5.0(2026-11-19)
   *  - Add a "Quoting" block so quoted tweets include the quoted author, text and link.
   *  - Add a "Replying to" block with the original tweet when replying; never invent missing parent text.
   *  - Show the copy icon on logged-out (server-rendered) pages via a shared selector candidate table.
   *  - On status pages only the focused tweet gets a button; cramped reply rows are skipped.
   *
   * Version 0.4.8(2026-10-03)
   *  - Count length by X's official rule (twitter-text v3): a URL counts 23, an emoji sequence is counted as a whole (weight 2), and the same count is used for both checking and cutting.
   *  - Raise the limit from 280 to 440 (about 220 CJK characters, or 440 Latin characters).
   *  - Cut at a line break or sentence-ending punctuation first, fall back to a space.
   *  - Line limit changes from "10 lines, blank lines included" to "15 lines, only non-empty lines".
   *  - Add the ellipsis only when content is actually missing. Tweets folded by X ("Show more") count as missing too.
   *  - Fix the extra "…" after long links, the handling of 3+ consecutive newlines, and the failed mark not being cleared.
   *
   * Version 0.4.7(2026-09-18)
   *  - Unify userscript metadata: English @name with @name:zh-CN, add @description:zh-CN, @license, @homepageURL.
   *  - Point GitHub URLs at GinWU05.
   *
   * Version 0.4.6(2024-09-19)
   *  - fix dark mode style
   *
   * Version 0.4.5(2024-05-31)
   * - fix find tweet link with edit history. 
   * 
   * Version 0.4.4(2024-05-25)
   * - fix find tweet link
   * 
   * Version 0.4.3(2024-05-17)
   * - fix match https://x.com 
   * 
   * Version 0.4.2(2024-05-17)
   *  - math https://x.com
   * 
   * Version 0.4.1(2024-04-24)
   *  - dev.user.js (dev mode) support set up USER_TEMPLATE environment variable.
   * 
   * Version 0.4.0 (2024-04-23)
   *  - Tweets are measured by character count, and if the character count exceeds the limit, it is replaced with an ellipsis;
   *  - If the number of line breaks in a tweet exceeds the limit, it is replaced with an ellipsis.
   *  - support environment variable
   *
   * Version 0.3.16 (2024-04-17)
   *  - Fix username's emoji cannot be copied
   *
   * Version 0.3.15 (2024-01-24)
   *  - Fix margin for copy-tweet-button
   *
   * Version 0.3.14 (2024-01-24)
   *  - Fix button style on status page.
   *
   * Version 0.3.13 (2023-01-11)
   *  - Fix add newline between original and translated text in Immersive Translate.
   *
   * Version 0.3.12 (2023-12-29)
   *  - Fix media static error result count, add card link count.
   *
   * Version 0.3.11 (2023-12-29)
   *  - Fix media static error result count.
   *
   * Version 0.3.10 (2023-12-29)
   *  - temp update status page style
   *  - update failedmark icon svg
   *
   * Version 0.3.9 (2023-12-29)
   *  - fix copy result is undefined
   *
   * Version 0.3.8 (2023-12-29)
   *  - notify about copy failed
   *
   * Version 0.3.7 (2023-12-29)
   *  - recover homepage and supportURL config.
   *
   * Version 0.3.6 (2023-12-29)
   *  - Media count support static git, video, and more media card.
   *
   * Version 0.3.5 (2023-12-25)
   *  - Rename script path of github repo.
   *
   * Version 0.3.4 (2023-12-25)
   *  - Update media count default template.
   *
   * Version 0.3.3 (2023-12-25)
   *  - Chore indent use 2 spaces.
   *  - Feat remove multiple blank lines.
   *
   * Version 0.3.2 (2023-12-24)
   *  - Chore indent use 2 spaces.
   *
   * Version 0.3.1 (2023-12-23)
   *  - Fixed issue with copying reposted tweets: now correctly retrieves user name.
   *  - Optimized the teewText format, when copy the context with `@usernmae` not line feed.
   *  - Fxied copy emoji. Pre-condition: The user's system supports displaying that emoji.
   *  - Feature: Statistics the pic total count, for base feature.
   *
   *
   * Version 0.3.0 (2023-12-23)
   *   - Public the script to Greasy Fork.
   *   - Delete updateURL, donwupdateURL.
   *
   * Version 0.2 (2023-12-13)
   *   - Added styles for the copy-tweet button, including support for dark mode.
   *   - Implemented a tooltip to show the result of the copy action.
   *   - Enhanced dark mode support for better user experience in various lighting conditions.
   *
   * Version 0.1 (2023-12-13)
   *   - Initial release.
   *   - Basic functionality to copy tweet text to clipboard with a simple template.
   */

  /**
   * Defines the styles for the copy button.
   * This includes support for dark mode and styling for various states like hover and focus.
   */
  const copyBtnStyle = /*css*/`
  .copy-tweet-button {
    --button-bg: #e5e6eb;
    --button-hover-bg: #d7dbe2;
    --button-text-color: #4e5969;
    --button-hover-text-color: #164de5;
    --button-border-radius: 6px;
    --button-diameter: 24px;
    --button-outline-width: 2px;
    --button-outline-color: #9f9f9f;
    --tooltip-bg: #1d2129;
    --toolptip-border-radius: 4px;
    --tooltip-font-family: JetBrains Mono, Consolas, Menlo, Roboto Mono, monospace;
    --tooltip-font-size: 12px;
    --tootip-text-color: #fff;
    --tooltip-padding-x: 7px;
    --tooltip-padding-y: 7px;
    --tooltip-offset: 8px;
    /* --tooltip-transition-duration: 0.3s; */
  }

  html[style*="color-scheme: dark"] .copy-tweet-button {
    --button-bg: #353434;
    --button-hover-bg: #464646;
    --button-text-color: #ccc;
    --button-outline-color: #999;
    --button-hover-text-color: #8bb9fe;
    --tooltip-bg: #f4f3f3;
    --tootip-text-color: #111;
  }

  .copy-tweet-button {
    box-sizing: border-box;
    width: var(--button-diameter);
    height: var(--button-diameter);
    border-radius: var(--button-border-radius);
    background-color: var(--button-bg);
    color: var(--button-text-color);
    border: none;
    cursor: pointer;
    position: relative;
    outline: var(--button-outline-width) solid transparent;
    transition: all 0.2s ease;
  }

  *:has(+ .copy-tweet-button) {
    margin-right: 8px !important;
  }

  /* On /status/ pages the focused tweet's name row is laid out differently, so the button needs
     a manual offset to line up with the rest of the action bar. */
  .copy-tweet-button--focused-tweet {
    position: absolute;
    top: -2px;
    right: calc(-1 * (var(--button-diameter) + 8px));
  }

  .tooltip {
    position: absolute;
    opacity: 0;
    left: calc(100% + var(--tooltip-offset));
    top: 50%;
    transform: translateY(-50%);
    white-space: nowrap;
    font: var(--tooltip-font-size) var(--tooltip-font-family);
    color: var(--tootip-text-color);
    background: var(--tooltip-bg);
    padding: var(--tooltip-padding-y) var(--tooltip-padding-x);
    border-radius: var(--toolptip-border-radius);
    pointer-events: none;
    transition: all var(--tooltip-transition-duration) cubic-bezier(0.68, -0.55, 0.265, 1.55);
  }

  .tooltip::before {
    content: attr(data-text-initial);
  }

  .tooltip::after {
    content: "";
    width: var(--tooltip-padding-y);
    height: var(--tooltip-padding-y);
    background: inherit;
    position: absolute;
    top: 50%;
    left: calc(var(--tooltip-padding-y) / 2 * -1);
    transform: translateY(-50%) rotate(45deg);
    z-index: -999;
    pointer-events: none;
  }

  .copy-tweet-button svg {
    position: absolute;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
  }

  .checkmark,
  .failedmark {
    display: none;
  }

  .copy-tweet-button:hover .tooltip,
  .copy-tweet-button:focus:not(:focus-visible) .tooltip {
    opacity: 1;
    visibility: visible;
  }

  .copy-tweet-button:focus:not(:focus-visible) .tooltip::before {
    content: attr(data-text-end);
  }
  .copy-tweet-button.copy-failed:focus:not(:focus-visible) .tooltip::before {
    content: attr(data-text-failed);
  }

  .copy-tweet-button:focus:not(:focus-visible) .clipboard {
    display: none;
  }

  .copy-tweet-button:focus:not(:focus-visible) .checkmark {
    display: block;
  }

  .copy-tweet-button.copy-failed:focus:not(:focus-visible) .checkmark {
    display: none;
  }

  .copy-tweet-button.copy-failed:focus:not(:focus-visible) .failedmark {
    display: block;
  }

  .copy-tweet-button:hover,
  .copy-tweet-button:focus {
    background-color: var(--button-hover-bg);
  }

  .copy-tweet-button:active {
    outline: var(--button-outline-width) solid var(--button-outline-color);
  }

  .copy-tweet-button:hover svg {
    color: var(--button-hover-text-color);
  }
  `;

  /**
   * Adds styles using the DOM method.
   * @param {string} cssText - The CSS style text to be added.
   */
  function addStyleWithDOM(cssText) {
    const styleNode = document.createElement('style')
    styleNode.appendChild(document.createTextNode(cssText));
    (document.querySelector('head') || document.documentElement).appendChild(styleNode)
  }

  /**
   * Adds styles using GM_addStyle and returns whether it was successful.
   * @param {string} cssText - The CSS style text to be added.
   * @returns {boolean} Whether the style was successfully added.
   */
  function addStyleWithGM(cssText) {
    const isGMAddStyleAvailable = typeof GM_addStyle !== 'undefined';
    if (isGMAddStyleAvailable) {
      GM_addStyle(cssText);
    }
    return isGMAddStyleAvailable;
  }

  // Execute style addition and check if it was successful
  const resultsOfEnforcement = addStyleWithGM(copyBtnStyle)

  // If unsuccessful, fallback to adding styles using the DOM method
  if (!resultsOfEnforcement) {
    addStyleWithDOM(copyBtnStyle)
  }

  /**
   * environment variable
   * @type {Object}
   * @property {string} MODE 'DEV' || 'PROD'
   * @property {string} USER_TEMPLATE
   */
  const ENV = {
    MODE: GM_getValue('ENV_MODE', 'PROD'),
    USER_TEMPLATE: GM_getValue('ENV_USER_TEMPLATE')
  }

  if (ENV.MODE !== 'PROD') {
    console.log(`share-tweet-copy: ${ENV.MODE}`)
  }

  /**
   * Contains functions to extract various pieces of data from a tweet element.
   */
  const tweetDataExtractors = {
    username: ({ tweetElement }) => findUserName({ tweetElement }), 
    userId: ({ tweetElement }) => findUserID({ tweetElement }),
    tweetText: ({ tweetElement }) => findTweetText({ tweetElement }),
    reply: ({ tweetElement }) => findReply({ tweetElement }),
    replyTo: ({ tweetElement }) => findReplyTo({ tweetElement }),
    quote: ({ tweetElement }) => findQuote({ tweetElement }),
    mediaCount: ({ tweetElement }) => findMediaCount({ tweetElement }),
    link: ({ tweetElement }) => findLink({ tweetElement })
  };

  /**
   * User-defined template for formatting tweet data.
   *
   * The parent tweet sits above (its own block), the commenter carries the "replying to"
   * marker on its author line, and the quoted tweet sits below (its own block).
   * Each block keeps its own author, text and permalink together.
   */
  const UserTemplate = ENV.USER_TEMPLATE || [
    `{{reply}}`,
    `{{replyTo}}{{username}} ({{userId}})`,
    ``,
    `{{tweetText}}`,
    ``,
    `{{mediaCount}}`,
    ``,
    `{{link}}`,
    ``,
    `{{quote}}`
  ].join('\n')

  /**
   * Adds a copy button to a tweet element.
   * @param {Object} param - Object containing the tweet element.
   * @param {Element} param.tweetElement - The tweet element.
   */
  function addCopyButtonToTweet({ tweetElement }) {
    // Only tweets have a text candidate; skip SSR recommendation/related blocks.
    if (!firstMatch(tweetElement, SELECTORS.tweetText)) {
      return;
    }
    if (tweetElement.querySelector('.copy-tweet-button')) {
      return;
    }

    // On status pages only the focused tweet gets a button; reply rows in the comment list don't.
    const focusedId = location.pathname.match(/\/status\/(\d+)/)?.[1];
    if (focusedId) {
      // SPA exposes the focused permalink via a <time> link; logged-out SSR has no <time> and the
      // first /status/ anchor may be the quoted/media link, so accept the tweet if ANY status link
      // points at the focused id (the focused article always links to itself).
      const hasFocusedLink = [...tweetElement.querySelectorAll('a[href*="/status/"]')]
        .some(a => a.href.includes(`/status/${focusedId}`));
      if (!hasFocusedLink) {
        return;
      }
    }

    let copyButton = document.createElement('button');
    copyButton.className = 'copy-tweet-button';

    // Where the button can actually live is decided below, from the host node's own layout;
    // logged-out SSR nests the name inside a Tailwind `truncate` box (overflow: hidden) that
    // would clip the button away completely.
    const host = findButtonHost({ tweetElement });
    const hostIsSpaNameRow = !!(host && host.closest && host.closest('[data-testid="User-Name"]'));

    applyFocusedTweetButtonStyle({ copyButton, focusedId, isServerRendered: !hostIsSpaNameRow });

    copyButton.innerHTML = /*html*/`
      <span data-text-initial="Copy to clipboard" data-text-end="Copied" data-text-failed="Copy failed, open the console for details!" class="tooltip"></span>
      <span>
        <svg xml:space="preserve" style="enable-background:new 0 0 512 512" viewBox="0 0 6.35 6.35" y="0" x="0"
          height="14" width="14" xmlns:xlink="http://www.w3.org/1999/xlink" version="1.1"
          xmlns="http://www.w3.org/2000/svg" class="clipboard">
          <g>
            <path fill="currentColor"
              d="M2.43.265c-.3 0-.548.236-.573.53h-.328a.74.74 0 0 0-.735.734v3.822a.74.74 0 0 0 .735.734H4.82a.74.74 0 0 0 .735-.734V1.529a.74.74 0 0 0-.735-.735h-.328a.58.58 0 0 0-.573-.53zm0 .529h1.49c.032 0 .049.017.049.049v.431c0 .032-.017.049-.049.049H2.43c-.032 0-.05-.017-.05-.049V.843c0-.032.018-.05.05-.05zm-.901.53h.328c.026.292.274.528.573.528h1.49a.58.58 0 0 0 .573-.529h.328a.2.2 0 0 1 .206.206v3.822a.2.2 0 0 1-.206.205H1.53a.2.2 0 0 1-.206-.205V1.529a.2.2 0 0 1 .206-.206z">
            </path>
          </g>
        </svg>
        <svg xml:space="preserve" style="enable-background:new 0 0 512 512" viewBox="0 0 24 24" y="0" x="0" height="14"
          width="14" xmlns:xlink="http://www.w3.org/1999/xlink" version="1.1" xmlns="http://www.w3.org/2000/svg"
          class="checkmark">
          <g>
            <path data-original="#000000" fill="currentColor"
              d="M9.707 19.121a.997.997 0 0 1-1.414 0l-5.646-5.647a1.5 1.5 0 0 1 0-2.121l.707-.707a1.5 1.5 0 0 1 2.121 0L9 14.171l9.525-9.525a1.5 1.5 0 0 1 2.121 0l.707.707a1.5 1.5 0 0 1 0 2.121z">
            </path>
          </g>
        </svg>
        <svg class="failedmark" xmlns="http://www.w3.org/2000/svg" height="14" width="14" viewBox="0 0 512 512">
          <path fill="#FF473E"
            d="m330.443 256l136.765-136.765c14.058-14.058 14.058-36.85 0-50.908l-23.535-23.535c-14.058-14.058-36.85-14.058-50.908 0L256 181.557L119.235 44.792c-14.058-14.058-36.85-14.058-50.908 0L44.792 68.327c-14.058 14.058-14.058 36.85 0 50.908L181.557 256L44.792 392.765c-14.058 14.058-14.058 36.85 0 50.908l23.535 23.535c14.058 14.058 36.85 14.058 50.908 0L256 330.443l136.765 136.765c14.058 14.058 36.85 14.058 50.908 0l23.535-23.535c14.058-14.058 14.058-36.85 0-50.908z" />
        </svg>
      </span>
    `

    if (host) {
      host.appendChild(copyButton);
    }

    copyButton.addEventListener('click', e => handleTweetCopyClick({ e, tweetElement }));
  }

  /**
   * Handles the copy button click event.
   * @param {Object} param - Object containing the event and tweet element.
   * @param {Event} param.e - The click event.
   * @param {Element} param.tweetElement - The tweet element.
   */
  function handleTweetCopyClick({ e, tweetElement }) {
    e.stopPropagation();
    // The logged-out SSR layout places the button inside the author's profile <a>; without
    // preventDefault a click would also trigger that link's navigation.
    e.preventDefault();
    e.currentTarget.classList.remove('copy-failed');

    try {
      let text = formatTweet({ tweetElement });
      copyTextToClipboard({ tweetElement, text });
    } catch (error) {
      handleCopyError({ tweetElement, error })
    }
  }

  /**
   * handles copy error
   * @param {Element} param.tweetElement - The tweet element.
   * @param {Error} param.error - The error object.
   */
  function handleCopyError({ tweetElement, error = new Error() }) {
    const copyTweetButton = tweetElement.querySelector('.copy-tweet-button');
    copyTweetButton.classList.add('copy-failed')
    console.error('Could not copy tweet: ', error);
  }

  /**
   * Finds the user name from a tweet element.
   * @param {Object} param - Object containing the tweet element.
   * @param {Element} param.tweetElement - The tweet element.
   * @returns {string} User Name.
   */
  function findUserName({ tweetElement }) {
    const nameElement = firstMatch(tweetElement, SELECTORS.userName);
    if (!nameElement) {
      return '';
    }
    // SPA: the display name sits in nameElement.firstChild (an element).
    // Logged-out SSR: nameElement is the .font-bold node and its firstChild is a Text node —
    // cloning that text node has no querySelectorAll(), which used to throw here.
    const first = nameElement.firstChild;
    if (!first) {
      return '';
    }
    const nameNode = first.nodeType === 1 ? first : nameElement;
    let clone = nameNode.cloneNode(true);
    if (clone.querySelectorAll) {
      // The copy button is appended into the name node; drop it so its markup whitespace
      // doesn't leak into the copied username.
      clone.querySelectorAll('.copy-tweet-button').forEach(btn => btn.remove());
      clone.querySelectorAll('img').forEach(img => {
        let altText = img.alt || '';
        let textNode = document.createTextNode(altText);
        img.parentNode.replaceChild(textNode, img);
      });
    }
    return (clone.textContent || '').trim();
  }

  /**
   * Finds the user ID from a tweet element.
   * @param {Object} param - Object containing the tweet element.
   * @param {Element} param.tweetElement - The tweet element.
   * @returns {string} User ID.
   */
  function findUserID({ tweetElement }) {
    // SPA keeps the last link (the handle); SSR falls back to the first candidate.
    const spaLinks = tweetElement.querySelectorAll(SELECTORS.userId[0]);
    const userIDElement = spaLinks.length
      ? spaLinks[spaLinks.length - 1]
      : firstMatch(tweetElement, SELECTORS.userId.slice(1));

    return userIDElement ? userIDElement.textContent : '';
  }

  /**
   * Shortens the tweet text for sharing. The ellipsis is added only when content is missing:
   * cut off here, or folded by X behind "Show more".
   *
   * Weights follow X's counting rule (twitter-text config v3): code points in the light ranges count 1,
   * everything else (CJK, emoji, ...) counts 2, and a URL counts 23.
   * https://docs.x.com/fundamentals/counting-characters
   * https://github.com/twitter/twitter-text/blob/master/config/v3.json
   * @param {string} tweetText
   * @param {boolean} folded X shows only part of the text, with a "Show more" link.
   * @returns {string} tweetText
   */
  function handleTweetText(tweetText, folded) {
    const MAX_TWEET_WEIGHT = 440;
    const MAX_TWEET_LINES = 15;
    const isLight = cp => cp <= 0x10FF || (cp >= 0x2000 && cp <= 0x200D) || (cp >= 0x2010 && cp <= 0x201F) || (cp >= 0x2032 && cp <= 0x2037);
    const isWordChar = token => token?.weight === 1 && /^[\p{L}\p{N}]/u.test(token.text);

    let text = tweetText.normalize('NFC');
    let truncated = false;

    // Only non-empty lines count, so blank lines between paragraphs are kept.
    const lines = [...text.matchAll(/^.*\S/gm)];
    if (lines.length > MAX_TWEET_LINES) {
      text = text.slice(0, lines[MAX_TWEET_LINES].index);
      truncated = true;
    }

    // A URL is a single token, so a cut never lands inside it.
    const segmenter = new Intl.Segmenter();
    const tokens = text.split(/(https?:\/\/\S+)/).flatMap((part, i) => i % 2
      ? [{ text: part, weight: 23 }]
      : [...segmenter.segment(part)].map(({ segment }) => ({ text: segment, weight: isLight(segment.codePointAt(0)) ? 1 : 2 })));

    let weight = 0;
    let index = 0;
    let tailStart = 0;
    for (const [i, token] of tokens.entries()) {
      weight += token.weight;
      if (weight > MAX_TWEET_WEIGHT) {
        // Within the last third of the budget, end at a line or sentence end, or at least not inside a word.
        let end = -1;
        for (const match of text.slice(0, index + 1).matchAll(/\n|[。！？]|[.!?](?=\s)/g)) {
          if (match.index >= tailStart && match.index < index) {
            end = match.index + 1;
          }
        }
        if (end < 0 && isWordChar(tokens[i - 1]) && isWordChar(token)) {
          const space = text.lastIndexOf(' ', index - 1);
          if (space >= tailStart) {
            end = space;
          }
        }
        text = text.slice(0, end < 0 ? index : end);
        truncated = true;
        break;
      }
      index += token.text.length;
      if (weight <= MAX_TWEET_WEIGHT * 2 / 3) {
        tailStart = index;
      }
    }

    if (ENV.MODE !== 'PROD') {
      console.log({ weight, truncated, folded });
    }

    text = text.trimEnd();
    return truncated || folded ? text + '...' : text;
  }

  /**
   * Finds the tweetText from a tweet element.
   * @param {Object} param - Object containing the tweet element.
   * @param {Element} param.tweetElement - The tweet element.
   * @returns {string} TweetText
   */
  function findTweetText({ tweetElement }) {
    const tweetTextDOM = firstMatch(tweetElement, SELECTORS.tweetText);
    if (!tweetTextDOM) {
      return '';
    }
    let clone = tweetTextDOM.cloneNode(true);
    clone.innerHTML = tweetTextDOM.innerHTML.replace('><br><font', '>\n\n<font');
    // Support copy the emoji, There are system compatibility issues that cannot be fully resolved.
    // Consider using a third-party emoji library to solve this problem.
    clone.querySelectorAll('img').forEach(img => {
      let altText = img.alt || '';
      let textNode = document.createTextNode(altText);
      img.parentNode.replaceChild(textNode, img);
    });
    // X shortens long link text by hiding the rest of the URL and appending a visible "…".
    clone.querySelectorAll('a span[aria-hidden="true"]').forEach(span => {
      if (span.textContent === '…') {
        span.remove();
      }
    });
    const folded = !!tweetTextDOM.nextElementSibling?.matches('[data-testid="tweet-text-show-more-link"]');

    return handleTweetText(clone.textContent, folded);
  }

  /**
   * Formats a reachable parent article as a reply-context block. The same
   * extractors as the main tweet are reused, so the text cleanup in
   * handleTweetText() (via findTweetText()) stays identical.
   * @param {Object} param - Object containing the parent article.
   * @param {Element} param.parentArticle - The parent tweet's article.
   * @returns {string} Reply block ending with a newline, or '' when empty.
   */
  function formatReplyFromArticle({ parentArticle }) {
    if (!parentArticle) {
      return '';
    }

    const username = findUserName({ tweetElement: parentArticle });
    const userId = findUserID({ tweetElement: parentArticle });
    const text = findTweetText({ tweetElement: parentArticle });
    const link = findLink({ tweetElement: parentArticle });
    if (!username && !text && !link) {
      return '';
    }

    const who = userId ? `${username} (${userId})`.trim() : username;
    // The parent is rendered as its own block (author, text, permalink); the "replying"
    // marker belongs to the commenter, see findReplyTo().
    const lines = [];
    if (who) {
      lines.push(who, '');
    }
    if (text) {
      lines.push(text, '');
    }
    if (link) {
      lines.push(link);
    }
    return lines.length ? lines.join('\n') + '\n' : '';
  }

  /**
   * Builds the original-tweet context for a reply.
   *
   * Path A: on a status page X renders the parent tweet as the article right
   *         before the focused one, so its full text is reachable.
   * Path B: elsewhere only the "Replying to @user" marker (and sometimes a
   *         parent permalink) is available; the parent text is never invented.
   * @param {Object} param - Object containing the tweet element.
   * @param {Element} param.tweetElement - The tweet element.
   * @returns {string} Reply block ending with a newline, or '' when not a reply.
   */
  function findReply({ tweetElement }) {
    if (!tweetElement) {
      return '';
    }

    const ownLink = findLink({ tweetElement });
    const ownId = ownLink && ownLink.match(/\/status\/(\d+)/)?.[1];

    // Path A — status page: ancestors are rendered above the focused tweet.
    const statusId = location.pathname.match(/\/status\/(\d+)/)?.[1];
    if (statusId && ownId === statusId) {
      const articles = [...document.querySelectorAll('article[role="article"], article[data-testid="tweet"]')];
      const index = articles.indexOf(tweetElement);
      if (index > 0) {
        const reply = formatReplyFromArticle({ parentArticle: articles[index - 1] });
        if (reply) {
          return reply;
        }
      }
    }

    // Path B — "Replying to @user" marker in the timeline / search results.
    const marker = [...tweetElement.querySelectorAll('div, span')]
      .filter(el => !el.closest('[data-testid="tweetText"]'))
      .map(el => ({ el, text: (el.textContent || '').trim() }))
      .find(({ text }) => /^(Replying to|回复|回覆)\s*@([A-Za-z0-9_]+)$/.test(text));
    const parentHandle = marker && marker.text.match(/@([A-Za-z0-9_]+)$/)?.[1];
    if (!parentHandle) {
      return '';
    }

    const parts = [];
    if (parentHandle) {
      parts.push(`@${parentHandle}`, '');
    }
    const parentLink = [...tweetElement.querySelectorAll('a[href*="/status/"]')]
      .map(a => a.href)
      .find(link => {
        const id = link.match(/\/status\/(\d+)/)?.[1];
        return id && id !== ownId;
      });
    if (parentLink) {
      parts.push(parentLink.replace(/\/history$/, ''));
    }
    return parts.length ? parts.join('\n') + '\n' : '';
  }

  /**
   * Builds the "replying to" marker that belongs to the commenter, not to the parent.
   * Returns e.g. `↩ Replying to Xiaowen (@ixiaowenz)`, or '' when the tweet is not a reply.
   * @param {Object} param - Object containing the tweet element.
   * @param {Element} param.tweetElement - The tweet element.
   * @returns {string} Marker without a trailing newline.
   */
  function findReplyTo({ tweetElement }) {
    if (!tweetElement) {
      return '';
    }

    const ownLink = findLink({ tweetElement });
    const ownId = ownLink && ownLink.match(/\/status\/(\d+)/)?.[1];

    // Path A — status page: the parent article sits right before the focused tweet.
    const statusId = location.pathname.match(/\/status\/(\d+)/)?.[1];
    if (statusId && ownId === statusId) {
      const articles = [...document.querySelectorAll('article[role="article"], article[data-testid="tweet"]')];
      const index = articles.indexOf(tweetElement);
      if (index > 0) {
        return '\u21A9\uFE0F ';
      }
    }

    // Path B — timeline / search: only a "Replying to @user" marker is available.
    const marker = [...tweetElement.querySelectorAll('div, span')]
      .filter(el => !el.closest('[data-testid="tweetText"]'))
      .map(el => (el.textContent || '').trim())
      .find(text => /^(Replying to|回复|回覆)\s*@([A-Za-z0-9_]+)$/.test(text));
    return marker ? '\u21A9\uFE0F ' : '';
  }

  /**
   * Finds the quoted tweet from a quote-tweet element.
   * A quote tweet holds two [data-testid="tweetText"] nodes: the main text
   * and the quoted tweet's text. Returns '' when there is no quote.
   * @param {Object} param - Object containing the tweet element.
   * @param {Element} param.tweetElement - The tweet element.
   * @returns {string} Formatted quote block, or '' when absent.
   */
  function findQuote({ tweetElement }) {
    const tweetTextDOMs = tweetElement.querySelectorAll('div[data-testid="tweetText"]');
    if (tweetTextDOMs.length < 2) {
      return '';
    }

    const quotedTextDOM = tweetTextDOMs[1];

    // The quoted author's User-Name shares an ancestor with the quoted text.
    let quoteCard = null;
    let node = quotedTextDOM.parentElement;
    while (node && node !== tweetElement) {
      if (node.querySelector('div[data-testid="User-Name"]')) {
        quoteCard = node;
        break;
      }
      node = node.parentElement;
    }
    if (!quoteCard) {
      return '';
    }

    // Quoted author: prefer the @handle, fall back to the display name.
    const quotedNameDOM = quoteCard.querySelector('div[data-testid="User-Name"]');
    let nameClone = quotedNameDOM.cloneNode(true);
    nameClone.querySelectorAll('img').forEach(img => {
      let altText = img.alt || '';
      let textNode = document.createTextNode(altText);
      img.parentNode.replaceChild(textNode, img);
    });
    // Keep the same `Name (@handle)` shape used by the main and parent blocks, so the quoted
    // author never shows up as a bare @handle.
    const nameText = (nameClone.textContent || '').replace(/\s+/g, ' ').trim();
    const handleMatch = nameText.match(/@\w+/);
    const quotedHandle = handleMatch ? handleMatch[0] : '';
    const quotedDisplayName = quotedHandle ? nameText.replace(quotedHandle, '').trim() : nameText;
    const quotedAuthor = quotedDisplayName && quotedHandle
      ? `${quotedDisplayName} (${quotedHandle})`
      : (quotedHandle || quotedDisplayName);

    // Quoted text: same cleaning as findTweetText.
    let clone = quotedTextDOM.cloneNode(true);
    clone.innerHTML = quotedTextDOM.innerHTML.replace('><br><font', '>\n\n<font');
    clone.querySelectorAll('img').forEach(img => {
      let altText = img.alt || '';
      let textNode = document.createTextNode(altText);
      img.parentNode.replaceChild(textNode, img);
    });
    clone.querySelectorAll('a span[aria-hidden="true"]').forEach(span => {
      if (span.textContent === '…') {
        span.remove();
      }
    });
    const folded = !!quotedTextDOM.nextElementSibling?.matches('[data-testid="tweet-text-show-more-link"]');
    const quotedText = handleTweetText(clone.textContent, folded);

    // Quoted permalink: a status link owned by the quoted card. Never climb out into the outer
    // tweet — its own timestamp link also ends in /status/<id> and would be copied as the quote.
    const ownStatusId = (() => {
      const ownLink = tweetElement.querySelector('a[href*="/status/"] time')?.closest('a')?.href
        || location.href;
      return ownLink.match(/\/status\/(\d+)/)?.[1];
    })();
    const isOtherStatusLink = href => {
      const id = href.match(/\/status\/(\d+)/)?.[1];
      return !!id && id !== ownStatusId;
    };

    const linksToScan = [...quoteCard.querySelectorAll('a[href*="/status/"]')];
    if (!linksToScan.some(a => isOtherStatusLink(a.href))) {
      // Older layouts wrap the whole card in an <a>. Walk up only while still inside the quote
      // card, stopping at the ancestor that also holds the main tweet text.
      const mainTextDOM = tweetTextDOMs[0];
      let wrapper = quoteCard.parentElement;
      while (wrapper && wrapper !== tweetElement && !wrapper.contains(mainTextDOM)) {
        if (wrapper.matches('a[href*="/status/"]')) {
          linksToScan.push(wrapper);
          break;
        }
        wrapper = wrapper.parentElement;
      }
    }

    // `/photo/1` and `/history` both point at the quoted status itself, so trim them.
    const quotedLink = linksToScan
      .map(a => a.href)
      .find(isOtherStatusLink)
      ?.replace(/\/(photo|video)\/\d+$/, '')
      .replace(/\/history$/, '');

    const quoteLines = [`🔁 Quoting ${quotedAuthor}:`, quotedText];
    if (quotedLink) {
      quoteLines.push(quotedLink);
    }
    return quoteLines.join('\n') + '\n';
  }

  /**
   * Finds the media count from a tweet element.
   * @param {Object} param - Object containing the tweet element.
   * @param {Element} param.tweetElement - The tweet element.
   * @returns {string} media count.
   */
  function findMediaCount({ tweetElement }) {
    const photoIcon = '\u{1F4F7}';   // 📷
    const videoIcon = '\u{1F3AC}';   // 🎬
    const gifIcon = '\u{1F39E}\u{FE0F}'; // 🎞️

    // A video / GIF is rendered as a `videoComponent` that also carries one `tweetPhoto`
    // (its poster frame), so raw `tweetPhoto` counts must subtract the players.
    const videoComponents = [...tweetElement.querySelectorAll('div[data-testid="videoComponent"]')];

    // A GIF is a `videoComponent` with a literal "GIF" badge. The badge text is a format
    // name (not localised), unlike the player's aria-label, which is translated per UI language.
    const isGif = vc => [...vc.querySelectorAll('*')].some(el =>
      el.children.length === 0 && (el.textContent || '').trim().toUpperCase() === 'GIF');
    const gifCount = videoComponents.filter(isGif).length;
    const videoCount = videoComponents.length - gifCount;

    const posterCount = tweetElement.querySelectorAll('div[data-testid="tweetPhoto"]')?.length || 0;
    const photoCount = Math.max(0, posterCount - videoComponents.length);
    const cardLinkCount = tweetElement.querySelectorAll('div[data-testid^="card"] a[href*="https://t.co"]')?.length || 0;

    const plural = (n, word) => `${n} ${word}${n > 1 ? 's' : ''}`;
    const parts = [];
    if (photoCount) parts.push(`${photoIcon} ${plural(photoCount, 'photo')}`);
    if (videoCount) parts.push(`${videoIcon} ${plural(videoCount, 'video')}`);
    if (gifCount) parts.push(`${gifIcon} ${plural(gifCount, 'GIF')}`);
    if (cardLinkCount) parts.push(`\u{1F517} ${plural(cardLinkCount, 'link')}`); // 🔗

    return parts.join(' · ');
  }

  /**
   * Finds the link from a tweet element.
   * @param {Object} param - Object containing the tweet element.
   * @param {Element} param.tweetElement - The tweet element.
   * @returns {string} tweet link.
   */
  const findLink = ({ tweetElement }) => {
    const StatusLink = [...tweetElement.querySelectorAll('a[href*="/status/"]')]
      ?.map(a => a.href)
      ?.find(link => /\/status\/\w+(\/history)?$/.test(link))
      ?.replace(/\/history$/, '')
    return StatusLink;
  }

  /**
   * Formats the tweet data according to the user-defined template.
   * @param {Object} param - Object containing the tweet element.
   * @param {Element} param.tweetElement - The tweet element.
   * @returns {string} Formatted tweet data.
   */
  function formatTweet({ tweetElement }) {
    let formatted = UserTemplate.replace(/\\{{/g, '{').replace(/\\}}/g, '}');
    formatted = formatted.replace(/{{(\w+)}}/g, (match, key) => {
      if (tweetDataExtractors[key]) {
        return tweetDataExtractors[key]({ tweetElement });
      }
      return match;
    });
    formatted = formatted.replace(/[ \t]+$/gm, '').replace(/\n{3,}/g, '\n\n')
    // An absent {{quote}} sits at the very top of the template and would leave a leading
    // blank line; trimming also drops the trailing blank when {{reply}} is empty.
    return formatted.trim();
  }

  /**
   * Copies text to the clipboard.
   * @param {Object} param - Object containing the tweet element.
   * @param {Element} param.tweetElement - The tweet element.
   * @param {string} param.text - Text to be copied.
   */
  function copyTextToClipboard({ tweetElement, text }) {
    navigator.clipboard.writeText(text).then(function () {
      console.log('Tweet copied to clipboard');
      console.log(text);
      console.log('===');
    }).catch(function (error) {
      handleCopyError({ tweetElement, error })
    });
  }

  // FIXME Temporary workaround: the /status/ layout puts the button row at a different offset.
  // Keep the offset declarative in `copyBtnStyle` so it can be adjusted with the other button CSS.
  const applyFocusedTweetButtonStyle = ({ copyButton, focusedId, isServerRendered }) => {
    // Server-rendered pages have no positioned ancestor near the name row, so an absolute
    // offset throws the button far off-screen; there it stays in normal flow instead.
    if (focusedId && !isServerRendered) {
      copyButton.classList.add('copy-tweet-button--focused-tweet');
    }
  }

  /**
   * Observes DOM mutations to add a copy button to new tweets.
   */
  let observer = new MutationObserver(function (mutations) {
    let articles = document.querySelectorAll(SELECTORS.article.join(','));
    articles.forEach(function (tweetElement) {
      if (!tweetElement.querySelector('.copy-tweet-button')) {
        addCopyButtonToTweet({ tweetElement });
      }
    });
  });

  // Start observing
  observer.observe(document.body, { childList: true, subtree: true });
})();
