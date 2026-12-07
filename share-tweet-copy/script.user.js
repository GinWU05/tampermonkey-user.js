// ==UserScript==
// @name              Share Tweet Copy
// @name:zh-CN        推文复制分享
// @namespace         https://screw-hand.com/
// @version           1.0.0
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

/**
 * Change Log
 *
 * Version 1.0.0(2026-12-07)
 *  - BREAKING: Rewrite DOM selectors, button injection, and extractors from scratch for X's New
 *    Desktop UI (`x-web`, Tailwind + Base UI). Legacy `rweb` Desktop UI support ends at v0.5.9.
 *  - Anchor the copy button inside the tweet header's top-right utility row (next to the `...`
 *    menu trigger) with left-aligned tooltips and `html[data-theme="dark"|"dim"]` theming,
 *    eliminating legacy `/status/` absolute-offset hacks.
 *  - Scope text, permalink, and media extraction strictly to the main tweet (excluding nested
 *    `[data-slot="embedded-tweet-frame"]` quote tweets), strip inline "Show more" buttons inside
 *    folded tweets, and deduplicate link preview card URLs.
 *  - Fix a bogus `@handle` / `↩️ ` prefix on a `/status/` page caused by the reply composer's
 *    "回复 @author" placeholder being read as a "Replying to" marker.
 *  - Hide the copy button on replies (thread continuations) in timelines and profiles for now;
 *    replies opened on their own `/status/` page still get it.
 *
 * Version 0.5.9(2026-11-30)
 *  - Keep exactly one link in the output: the focused tweet's own permalink. The parent block
 *    on replies and the quoted block on quote tweets now carry author + text only, so there is
 *    never a second URL to click by mistake.
 *
 * Version 0.5.8(2026-11-30)
 *  - Drop a trailing relative-time segment (`·1小时`, `·2h`, `·昨天`) from author names, so the
 *    signature stays `Name (@handle)` and only a recognised trailing time shape is removed.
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

(function () {
  'use strict';

  /**
   * Selectors targeting X's New Desktop UI (`x-web`, Tailwind + Base UI).
   * Legacy `rweb` (`data-testid="tweet"` / `User-Name`) support ended at v0.5.9.
   */
  const SELECTORS = {
    article: 'article',
    embeddedQuote: '[data-slot="embedded-tweet-frame"]',
    postAvatar: '[data-post-avatar="true"]',
    menuTrigger: 'button[data-slot="xds-menu-trigger"]',
    engagementAction: '[data-engagement-action]',
    userName: 'a.x-link[href^="/"] div.font-semibold[dir="auto"]',
    userId: 'a.x-link[href^="/"] span[dir="ltr"]',
    tweetText: 'div.whitespace-pre-wrap[dir="auto"]',
    statusLink: 'a[href*="/status/"]',
    photoImg: 'img[src*="pbs.twimg.com/media/"]',
    video: 'video',
    cardLink: 'a[href^="https://t.co/"]'
  };

  /**
   * True when `el` sits inside a nested embedded quote card within `root`.
   * @param {Element} el
   * @param {Element} root
   * @returns {boolean}
   */
  function isInsideEmbeddedQuote(el, root) {
    const quoteFrame = el.closest(SELECTORS.embeddedQuote);
    return !!(quoteFrame && root.contains(quoteFrame) && quoteFrame !== root);
  }

  /**
   * Queries elements inside `root` while excluding any nested embedded quote tweet.
   * @param {Element} root
   * @param {string} selector
   * @returns {Element[]}
   */
  function queryMainAll(root, selector) {
    return [...root.querySelectorAll(selector)].filter(el => !isInsideEmbeddedQuote(el, root));
  }

  /**
   * Queries the first element inside `root` outside any nested embedded quote tweet.
   * @param {Element} root
   * @param {string} selector
   * @returns {Element|null}
   */
  function queryMain(root, selector) {
    return queryMainAll(root, selector)[0] || null;
  }

  /**
   * Returns top-level tweet `<article>` elements on the page (excluding nested quote articles).
   * @param {Document|Element} [scope=document]
   * @returns {Element[]}
   */
  function getTweetArticles(scope = document) {
    return [...scope.querySelectorAll(SELECTORS.article)].filter(article => {
      if (article.closest(SELECTORS.embeddedQuote)) return false;
      return !!(article.querySelector(SELECTORS.postAvatar) || queryMain(article, SELECTORS.statusLink));
    });
  }

  /**
   * Drops a trailing relative-time segment from a display name, e.g. `WuWu Universe·1小时`
   * or `Name·2h`. Only a trailing `·` followed by a recognised time shape is removed, so a
   * legitimate name that merely contains a middle dot survives.
   * @param {string} text - Raw display name text.
   * @returns {string} Display name without the trailing time marker.
   */
  function stripRelativeTime(text) {
    const TIME_SUFFIX = /\s*[·•]\s*(刚刚|刚才|今天|昨天|前天|\d+\s*(秒|分钟|小时|天|周|个月|年|秒钟)|\d+\s*(s|m|h|d|w|y)|\d{1,2}\s*月\s*\d{1,2}\s*日|\d{4}\s*年\s*\d{1,2}\s*月)\s*$/i;
    let out = (text || '').trim();
    while (TIME_SUFFIX.test(out)) {
      out = out.replace(TIME_SUFFIX, '').trim();
    }
    return out;
  }

  /**
   * True when an element clips its own content (`overflow` other than visible).
   * @param {Element} el - Element to inspect.
   * @returns {boolean} Whether the element clips overflowing children.
   */
  function clipsOverflow(el) {
    const s = getComputedStyle(el);
    return [s.overflow, s.overflowX, s.overflowY].some(v => v && v !== 'visible');
  }

  /**
   * Picks where the copy button should be inserted on X New Desktop UI.
   * Prefers the tweet header's top-right utility row (beside the `...` menu trigger),
   * which is a non-clipping flex row shared by both timeline and `/status/` layouts.
   * Falls back to a non-clipping ancestor of the author name row if no menu trigger exists.
   * @param {Object} param
   * @param {Element} param.tweetElement
   * @returns {{ host: Element, before: Element|null, align: 'right'|'left' }|null}
   */
  function findButtonHost({ tweetElement }) {
    const menuTrigger = queryMainAll(tweetElement, SELECTORS.menuTrigger)
      .find(btn => !btn.closest(SELECTORS.engagementAction));
    if (menuTrigger && menuTrigger.parentElement) {
      return { host: menuTrigger.parentElement, before: menuTrigger, align: 'right' };
    }

    const nameEl = queryMain(tweetElement, SELECTORS.userName);
    if (!nameEl) return null;
    let host = nameEl;
    while (host && host !== tweetElement && (clipsOverflow(host) || host.tagName === 'A')) {
      host = host.parentElement;
    }
    const target = host && host !== tweetElement ? host : nameEl;
    return { host: target, before: null, align: 'left' };
  }

  /**
   * Styles for the copy button in X's New Desktop UI (light / dark / dim themes).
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
    --tooltip-border-radius: 4px;
    --tooltip-font-family: JetBrains Mono, Consolas, Menlo, Roboto Mono, monospace;
    --tooltip-font-size: 12px;
    --tooltip-text-color: #fff;
    --tooltip-padding-x: 7px;
    --tooltip-padding-y: 7px;
    --tooltip-offset: 8px;
    --tooltip-transition-duration: 0.2s;
  }

  html[data-theme="dark"] .copy-tweet-button,
  html[data-theme="dim"] .copy-tweet-button {
    --button-bg: #353434;
    --button-hover-bg: #464646;
    --button-text-color: #ccc;
    --button-outline-color: #999;
    --button-hover-text-color: #8bb9fe;
    --tooltip-bg: #f4f3f3;
    --tooltip-text-color: #111;
  }

  .copy-tweet-button {
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    width: var(--button-diameter);
    height: var(--button-diameter);
    padding: 0;
    border-radius: var(--button-border-radius);
    background-color: var(--button-bg);
    color: var(--button-text-color);
    border: none;
    cursor: pointer;
    position: relative;
    outline: var(--button-outline-width) solid transparent;
    transition: all 0.2s ease;
    z-index: 2;
  }

  .copy-tweet-button .tooltip {
    position: absolute;
    opacity: 0;
    visibility: hidden;
    left: calc(100% + var(--tooltip-offset));
    top: 50%;
    transform: translateY(-50%);
    white-space: nowrap;
    font: var(--tooltip-font-size) var(--tooltip-font-family);
    color: var(--tooltip-text-color);
    background: var(--tooltip-bg);
    padding: var(--tooltip-padding-y) var(--tooltip-padding-x);
    border-radius: var(--tooltip-border-radius);
    pointer-events: none;
    transition: all var(--tooltip-transition-duration) cubic-bezier(0.68, -0.55, 0.265, 1.55);
    z-index: 30;
  }

  .copy-tweet-button .tooltip::before {
    content: attr(data-text-initial);
  }

  .copy-tweet-button .tooltip::after {
    content: "";
    width: var(--tooltip-padding-y);
    height: var(--tooltip-padding-y);
    background: inherit;
    position: absolute;
    top: 50%;
    left: calc(var(--tooltip-padding-y) / 2 * -1);
    transform: translateY(-50%) rotate(45deg);
    z-index: -1;
    pointer-events: none;
  }

  /* When anchored in the top-right header action slot, open the tooltip to the left so it never clips. */
  .copy-tweet-button--align-right .tooltip {
    left: auto;
    right: calc(100% + var(--tooltip-offset));
  }

  .copy-tweet-button--align-right .tooltip::after {
    left: auto;
    right: calc(var(--tooltip-padding-y) / 2 * -1);
  }

  .copy-tweet-button svg {
    position: absolute;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
  }

  .copy-tweet-button .checkmark,
  .copy-tweet-button .failedmark {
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
   * @param {string} cssText
   */
  function addStyleWithDOM(cssText) {
    const styleNode = document.createElement('style');
    styleNode.appendChild(document.createTextNode(cssText));
    (document.querySelector('head') || document.documentElement).appendChild(styleNode);
  }

  /**
   * Adds styles using GM_addStyle and returns whether it was successful.
   * @param {string} cssText
   * @returns {boolean}
   */
  function addStyleWithGM(cssText) {
    const isGMAddStyleAvailable = typeof GM_addStyle !== 'undefined';
    if (isGMAddStyleAvailable) {
      GM_addStyle(cssText);
    }
    return isGMAddStyleAvailable;
  }

  if (!addStyleWithGM(copyBtnStyle)) {
    addStyleWithDOM(copyBtnStyle);
  }

  /**
   * Environment variables set optionally by dev.user.js.
   * @type {{ MODE: string, USER_TEMPLATE: string|undefined }}
   */
  const ENV = {
    MODE: typeof GM_getValue !== 'undefined' ? GM_getValue('ENV_MODE', 'PROD') : 'PROD',
    USER_TEMPLATE: typeof GM_getValue !== 'undefined' ? GM_getValue('ENV_USER_TEMPLATE') : ''
  };

  if (ENV.MODE !== 'PROD') {
    console.log(`share-tweet-copy: ${ENV.MODE}`);
  }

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
  ].join('\n');

  /**
   * True when a timeline / profile row is a reply (thread continuation): X draws a connector
   * line above the avatar (a sibling placed before `[data-post-avatar]`), or the row carries an
   * explicit "Replying to @user" marker.
   * @param {Object} param
   * @param {Element} param.tweetElement
   * @returns {boolean}
   */
  function isTimelineReply({ tweetElement }) {
    const avatar = queryMain(tweetElement, SELECTORS.postAvatar);
    if (avatar && avatar.previousElementSibling) {
      return true;
    }
    return !!findReplyingToMarker({ tweetElement });
  }

  /**
   * Adds a copy button to a tweet element.
   * @param {Object} param
   * @param {Element} param.tweetElement
   */
  function addCopyButtonToTweet({ tweetElement }) {
    if (tweetElement.querySelector('.copy-tweet-button')) {
      return;
    }

    const ownLink = findLink({ tweetElement });
    if (!ownLink && !queryMain(tweetElement, SELECTORS.tweetText)) {
      return;
    }

    // On status pages only the focused tweet gets a button; reply rows in the comment list don't.
    // On timelines / profiles, replies (thread continuations) get no button for now.
    const focusedId = location.pathname.match(/\/status\/(\d+)/)?.[1];
    if (!focusedId && isTimelineReply({ tweetElement })) {
      return;
    }
    if (focusedId) {
      const hasFocusedLink = queryMainAll(tweetElement, SELECTORS.statusLink)
        .some(a => (a.getAttribute('href') || '').includes(`/status/${focusedId}`));
      if (!hasFocusedLink) {
        return;
      }
    }

    const placement = findButtonHost({ tweetElement });
    if (!placement) {
      return;
    }

    const copyButton = document.createElement('button');
    copyButton.type = 'button';
    copyButton.className = placement.align === 'right'
      ? 'copy-tweet-button copy-tweet-button--align-right'
      : 'copy-tweet-button';
    copyButton.setAttribute('aria-label', 'Copy tweet');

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
    `;

    if (placement.before) {
      placement.host.insertBefore(copyButton, placement.before);
    } else {
      placement.host.appendChild(copyButton);
    }

    copyButton.addEventListener('click', e => handleTweetCopyClick({ e, tweetElement }));
  }

  /**
   * Handles the copy button click event.
   * @param {Object} param
   * @param {Event} param.e
   * @param {Element} param.tweetElement
   */
  function handleTweetCopyClick({ e, tweetElement }) {
    e.stopPropagation();
    e.preventDefault();
    e.currentTarget.classList.remove('copy-failed');

    try {
      const text = formatTweet({ tweetElement });
      copyTextToClipboard({ tweetElement, text });
    } catch (error) {
      handleCopyError({ tweetElement, error });
    }
  }

  /**
   * Handles copy failure UI state and logging.
   * @param {Object} param
   * @param {Element} param.tweetElement
   * @param {Error} [param.error]
   */
  function handleCopyError({ tweetElement, error = new Error() }) {
    const copyTweetButton = tweetElement.querySelector('.copy-tweet-button');
    if (copyTweetButton) {
      copyTweetButton.classList.add('copy-failed');
    }
    console.error('Could not copy tweet: ', error);
  }

  /**
   * Extracts clean display name from a tweet (or embedded quote) root.
   * @param {Element} root
   * @returns {string}
   */
  function extractUserName(root) {
    const nameEl = queryMainAll(root, SELECTORS.userName)
      .find(el => !el.closest(SELECTORS.tweetText));
    if (!nameEl) {
      return '';
    }
    const clone = nameEl.cloneNode(true);
    clone.querySelectorAll('.copy-tweet-button').forEach(btn => btn.remove());
    clone.querySelectorAll('img').forEach(img => {
      const textNode = document.createTextNode(img.alt || '');
      img.parentNode.replaceChild(textNode, img);
    });
    return stripRelativeTime((clone.textContent || '').trim());
  }

  /**
   * Finds the user display name from a tweet element.
   * @param {Object} param
   * @param {Element} param.tweetElement
   * @returns {string}
   */
  function findUserName({ tweetElement }) {
    return extractUserName(tweetElement);
  }

  /**
   * Extracts the `@handle` from a tweet (or embedded quote) root.
   * @param {Element} root
   * @returns {string}
   */
  function extractUserID(root) {
    const handleSpan = queryMainAll(root, SELECTORS.userId)
      .find(el => !el.closest(SELECTORS.tweetText) && /^@[A-Za-z0-9_]+$/.test((el.textContent || '').trim()));
    if (handleSpan) {
      return handleSpan.textContent.trim();
    }
    const profileLink = queryMainAll(root, 'a.x-link[href^="/"]')
      .find(a => !a.closest(SELECTORS.tweetText) && /^\/[A-Za-z0-9_]+$/.test(a.getAttribute('href') || '') && (a.textContent || '').trim().startsWith('@'));
    return profileLink ? profileLink.textContent.trim() : '';
  }

  /**
   * Finds the `@handle` from a tweet element.
   * @param {Object} param
   * @param {Element} param.tweetElement
   * @returns {string}
   */
  function findUserID({ tweetElement }) {
    return extractUserID(tweetElement);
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
   * @param {boolean} folded X shows only part of the text, with a "Show more" button.
   * @returns {string}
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
   * Extracts and normalizes tweet body text from a tweet (or embedded quote) root.
   * Handles Immersive Translate `<font>` nodes, emoji `<img>` tags, folded "Show more"
   * inline buttons, and truncated link `…` spans.
   * @param {Element} root
   * @returns {string}
   */
  function extractTweetText(root) {
    const tweetTextDOM = queryMain(root, SELECTORS.tweetText);
    if (!tweetTextDOM) {
      return '';
    }

    const clone = tweetTextDOM.cloneNode(true);
    // Keep a blank line before Immersive Translate's injected <font> translation block.
    clone.innerHTML = clone.innerHTML.replace(/><br><font/g, '>\n\n<font');

    // In x-web, long tweets append a "Show more" / "显示更多" <button> directly inside tweetText.
    const inlineButtons = [...clone.querySelectorAll('button')];
    const folded = inlineButtons.length > 0 ||
      !!tweetTextDOM.nextElementSibling?.matches('button');
    inlineButtons.forEach(btn => btn.remove());

    clone.querySelectorAll('img').forEach(img => {
      const textNode = document.createTextNode(img.alt || '');
      img.parentNode.replaceChild(textNode, img);
    });

    // Drop hidden ellipsis artifacts inside shortened links.
    clone.querySelectorAll('a span[aria-hidden="true"]').forEach(span => {
      if (span.textContent === '…') {
        span.remove();
      }
    });

    return handleTweetText(clone.textContent || '', folded);
  }

  /**
   * Finds the main tweet text from a tweet element.
   * @param {Object} param
   * @param {Element} param.tweetElement
   * @returns {string}
   */
  function findTweetText({ tweetElement }) {
    return extractTweetText(tweetElement);
  }

  /**
   * Formats a reachable parent article as a reply-context block (author + text, no second URL).
   * @param {Object} param
   * @param {Element} param.parentArticle
   * @returns {string}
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
    const lines = [];
    if (who) {
      lines.push(who, '');
    }
    if (text) {
      lines.push(text);
    }
    return lines.length ? lines.join('\n') + '\n' : '';
  }

  /**
   * Finds the "Replying to @user" marker text of a tweet, if present.
   * Skips the tweet body and any reply composer: on a `/status/` page the focused tweet
   * contains a reply form whose placeholder reads "回复 @author" / "Reply to @author",
   * which must not be mistaken for a reply marker.
   * @param {Object} param
   * @param {Element} param.tweetElement
   * @returns {string|undefined} Marker text such as `回复 @handle`.
   */
  function findReplyingToMarker({ tweetElement }) {
    return queryMainAll(tweetElement, 'div, span')
      .filter(el => !el.closest(`${SELECTORS.tweetText}, form, [contenteditable], [role="textbox"]`))
      .map(el => (el.textContent || '').trim())
      .find(text => /^(Replying to|回复|回覆)\s*@([A-Za-z0-9_]+)$/.test(text));
  }

  /**
   * Builds the original-tweet context for a reply.
   * Path A (status page): the parent article sits right before the focused tweet.
   * Path B (timeline): fallback to the "Replying to @user" marker when present.
   * @param {Object} param
   * @param {Element} param.tweetElement
   * @returns {string}
   */
  function findReply({ tweetElement }) {
    if (!tweetElement) {
      return '';
    }

    const ownLink = findLink({ tweetElement });
    const ownId = ownLink && ownLink.match(/\/status\/(\d+)/)?.[1];

    const statusId = location.pathname.match(/\/status\/(\d+)/)?.[1];
    if (statusId && ownId === statusId) {
      const articles = getTweetArticles(document);
      const index = articles.indexOf(tweetElement);
      if (index > 0) {
        const reply = formatReplyFromArticle({ parentArticle: articles[index - 1] });
        if (reply) {
          return reply;
        }
      }
    }

    const marker = findReplyingToMarker({ tweetElement });
    const parentHandle = marker && marker.match(/@([A-Za-z0-9_]+)$/)?.[1];
    return parentHandle ? `@${parentHandle}\n` : '';
  }

  /**
   * Builds the reply prefix (`↩️ `) for a commenter's author line when the tweet is a reply.
   * @param {Object} param
   * @param {Element} param.tweetElement
   * @returns {string}
   */
  function findReplyTo({ tweetElement }) {
    if (!tweetElement) {
      return '';
    }

    const ownLink = findLink({ tweetElement });
    const ownId = ownLink && ownLink.match(/\/status\/(\d+)/)?.[1];

    const statusId = location.pathname.match(/\/status\/(\d+)/)?.[1];
    if (statusId && ownId === statusId) {
      const articles = getTweetArticles(document);
      const index = articles.indexOf(tweetElement);
      if (index > 0) {
        return '\u21A9\uFE0F ';
      }
    }

    return findReplyingToMarker({ tweetElement }) ? '\u21A9\uFE0F ' : '';
  }

  /**
   * Finds the embedded quoted tweet (`[data-slot="embedded-tweet-frame"]`) and formats it
   * as `🔁 Quoting Name (@handle):\n<text>\n` without adding a second URL.
   * @param {Object} param
   * @param {Element} param.tweetElement
   * @returns {string}
   */
  function findQuote({ tweetElement }) {
    const quoteFrame = tweetElement.querySelector(SELECTORS.embeddedQuote);
    if (!quoteFrame) {
      return '';
    }

    const quotedDisplayName = extractUserName(quoteFrame);
    const quotedHandle = extractUserID(quoteFrame);
    const quotedAuthor = quotedDisplayName && quotedHandle
      ? `${quotedDisplayName} (${quotedHandle})`
      : (quotedHandle || quotedDisplayName);
    const quotedText = extractTweetText(quoteFrame);

    if (!quotedAuthor && !quotedText) {
      return '';
    }

    const lines = [`🔁 Quoting ${quotedAuthor}:`];
    if (quotedText) {
      lines.push(quotedText);
    }
    return lines.join('\n') + '\n';
  }

  /**
   * True when an `x-web` `<video>` represents an animated GIF rather than a regular video.
   * Checks both the CDN path (`tweet_video` / `tweet_video_thumb`) and the non-localised
   * literal `GIF` badge inside the player wrapper.
   * @param {HTMLVideoElement} video
   * @returns {boolean}
   */
  function isGifVideo(video) {
    const src = video.getAttribute('src') || '';
    const poster = video.getAttribute('poster') || '';
    if (/\/tweet_video(_thumb)?\//.test(src) || /\/tweet_video(_thumb)?\//.test(poster)) {
      return true;
    }
    const wrapper = video.parentElement;
    if (!wrapper) return false;
    return [...wrapper.querySelectorAll('*')].some(
      el => el.children.length === 0 && (el.textContent || '').trim().toUpperCase() === 'GIF'
    );
  }

  /**
   * Counts media attached to the main tweet (excluding any embedded quoted tweet):
   * photos (`📷`), videos (`🎬`), GIFs (`🎞️`), and external preview link cards (`🔗`).
   * @param {Object} param
   * @param {Element} param.tweetElement
   * @returns {string}
   */
  function findMediaCount({ tweetElement }) {
    const photoIcon = '\u{1F4F7}';       // 📷
    const videoIcon = '\u{1F3AC}';       // 🎬
    const gifIcon = '\u{1F39E}\u{FE0F}'; // 🎞️
    const linkIcon = '\u{1F517}';        // 🔗

    const videos = queryMainAll(tweetElement, SELECTORS.video);
    const gifCount = videos.filter(isGifVideo).length;
    const videoCount = videos.length - gifCount;

    // Real photo attachments come from pbs.twimg.com/media/, which excludes avatars
    // (profile_images), video/GIF posters (amplify_video_thumb / tweet_video_thumb),
    // and link card previews (card_img).
    const photoCount = queryMainAll(tweetElement, SELECTORS.photoImg).length;

    // Link preview cards sit outside tweetText and often render two <a> tags with the
    // same t.co href (preview image + domain caption), so deduplicate by href.
    const cardUrls = new Set(
      queryMainAll(tweetElement, SELECTORS.cardLink)
        .filter(a => !a.closest(SELECTORS.tweetText))
        .map(a => a.href)
    );
    const cardLinkCount = cardUrls.size;

    const plural = (n, word) => `${n} ${word}${n > 1 ? 's' : ''}`;
    const parts = [];
    if (photoCount) parts.push(`${photoIcon} ${plural(photoCount, 'photo')}`);
    if (videoCount) parts.push(`${videoIcon} ${plural(videoCount, 'video')}`);
    if (gifCount) parts.push(`${gifIcon} ${plural(gifCount, 'GIF')}`);
    if (cardLinkCount) parts.push(`${linkIcon} ${plural(cardLinkCount, 'link')}`);

    return parts.join(' · ');
  }

  /**
   * Finds the main tweet's canonical permalink (excluding embedded quote permalinks).
   * @param {Object} param
   * @param {Element} param.tweetElement
   * @returns {string}
   */
  function findLink({ tweetElement }) {
    const statusLink = queryMainAll(tweetElement, SELECTORS.statusLink)
      .map(a => a.href)
      .find(link => /\/status\/\d+(\/history)?$/.test(link))
      ?.replace(/\/history$/, '');
    return statusLink || '';
  }

  /**
   * Formats the tweet data according to the user-defined template.
   * @param {Object} param
   * @param {Element} param.tweetElement
   * @returns {string}
   */
  function formatTweet({ tweetElement }) {
    let formatted = UserTemplate.replace(/\\{{/g, '{').replace(/\\}}/g, '}');
    formatted = formatted.replace(/{{(\w+)}}/g, (match, key) => {
      if (tweetDataExtractors[key]) {
        return tweetDataExtractors[key]({ tweetElement });
      }
      return match;
    });
    formatted = formatted.replace(/[ \t]+$/gm, '').replace(/\n{3,}/g, '\n\n');
    return formatted.trim();
  }

  /**
   * Copies text to the clipboard.
   * @param {Object} param
   * @param {Element} param.tweetElement
   * @param {string} param.text
   */
  function copyTextToClipboard({ tweetElement, text }) {
    navigator.clipboard.writeText(text).then(function () {
      console.log('Tweet copied to clipboard');
      console.log(text);
      console.log('===');
    }).catch(function (error) {
      handleCopyError({ tweetElement, error });
    });
  }

  /**
   * Scans the current document for top-level tweets and injects missing copy buttons.
   */
  function scanTweets() {
    getTweetArticles(document).forEach(tweetElement => {
      if (!tweetElement.querySelector('.copy-tweet-button')) {
        addCopyButtonToTweet({ tweetElement });
      }
    });
  }

  const observer = new MutationObserver(() => {
    scanTweets();
  });

  scanTweets();
  observer.observe(document.body, { childList: true, subtree: true });
})();
