// contentScript.js
// This script runs on the user’s Pinterest boards and saved pages. It injects a
// button into the page that allows the user to explicitly trigger a scan of
// their board counts. When clicked the button collects the name and pin
// counts of each board that is currently visible on the page and sends that
// information to the background service worker. The background script then
// persists the latest counts and computes differences against prior values.

(() => {
  // Guard against multiple injections
  if (window.__pinterestAnalyticsButtonInjected) {
    return;
  }
  window.__pinterestAnalyticsButtonInjected = true;

  /**
   * Attempt to parse the list of boards on the page. Pinterest uses
   * data‑test‑id attributes on many of its internal components, but these
   * attributes can change over time. This function attempts to be robust to
   * minor variations by first looking for board card containers and
   * associated fields, then falling back to regex extraction on the card text.
   *
   * Each returned object has the shape { name: string, count: number, secret: boolean }.
   */
  function parseBoardCards() {
    const boards = [];
    // On modern Pinterest profiles the boards appear within elements that
    // carry the data‑test‑id "profile-board-card". Each card contains a
    // title and a count of pins, both of which we can extract.
    let cards = Array.from(document.querySelectorAll('[data-test-id="profile-board-card"]'));
    // Fallback: if no such elements exist, attempt to gather from generic
    // board card wrappers (older markup may use different ids).
    if (cards.length === 0) {
      cards = Array.from(document.querySelectorAll('[data-test-id^="boardCard-"]'));
    }
    // Fallback: broad search for list items labelled as boards
    if (cards.length === 0) {
      cards = Array.from(document.querySelectorAll('[data-test-id="board-card"]'));
    }

    cards.forEach((card) => {
      let name = null;
      let count = null;
      let secret = false;
      // Extract the board name. It is usually contained in a <h2> within
      // a container marked with data-test-id="board-card-title".
      const nameContainer = card.querySelector('[data-test-id="board-card-title"] h2');
      if (nameContainer && nameContainer.textContent.trim()) {
        name = nameContainer.textContent.trim();
      } else {
        // Fallback: find any h2 inside the card
        const h2 = card.querySelector('h2');
        if (h2 && h2.textContent.trim()) {
          name = h2.textContent.trim();
        }
      }
      // Extract the pin count by searching the text content for a number
      // followed by words such as "pin", "pins" or the Russian equivalents.
      const rawText = card.textContent.replace(/\u202f/g, ' ').replace(/,/g, '');
      const countMatch = rawText.match(/([0-9]+)/);
      if (countMatch) {
        // Before trusting this number, ensure it is followed by a word
        // indicating pins. Look ahead within 10 characters.
        const idx = rawText.indexOf(countMatch[0]);
        const after = rawText.slice(idx + countMatch[0].length, idx + countMatch[0].length + 12);
        if (/(?:pin|pins|пин|пина|пинов)/i.test(after)) {
          count = parseInt(countMatch[0], 10);
        }
      }
      // Determine if the board is secret. The secret icon may have an
      // aria-label in English ("Secret board") or Russian ("секретной").
      const secretIcon = card.querySelector('svg[aria-label*="secret" i], svg[aria-label*="секрет" i]');
      if (secretIcon) {
        secret = true;
      }
      if (name && typeof count === 'number') {
        boards.push({ name, count, secret });
      }
    });
    return boards;
  }

  /**
   * Sends the parsed board data to the background service worker. If no
   * boards are found, an informational alert is shown to the user.
   */
  function collectDataAndSend() {
    const boards = parseBoardCards();
    if (boards.length === 0) {
      window.alert('No boards were detected on this page. Please scroll to load your boards and try again.');
      return;
    }
    chrome.runtime.sendMessage({ type: 'boardData', boards });
    window.alert('Board data captured. You can open the extension popup to see your updated analytics.');
  }

  /**
   * Creates the floating button on the page. The button is positioned in the
   * top‑right corner and uses the Pinterest colour palette so it looks
   * natural on the site. A click handler triggers the collection routine.
   */
  function createButton() {
    const btn = document.createElement('button');
    btn.textContent = 'Count Pins';
    btn.style.position = 'fixed';
    // Position near the bottom right of the page so it sits close to the
    // native “Create” button Pinterest shows at the bottom of the boards list.
    btn.style.bottom = '80px';
    btn.style.right = '20px';
    btn.style.zIndex = '99999';
    btn.style.padding = '10px 14px';
    btn.style.backgroundColor = '#E60023';
    btn.style.color = '#fff';
    btn.style.border = 'none';
    btn.style.borderRadius = '4px';
    btn.style.boxShadow = '0 2px 4px rgba(0,0,0,0.2)';
    btn.style.cursor = 'pointer';
    btn.style.fontSize = '14px';
    btn.addEventListener('click', collectDataAndSend);
    document.body.appendChild(btn);
  }

  // Inject the button once the DOM has finished loading. Using requestIdleCallback
  // helps defer our work until Pinterest has completed its own initial
  // rendering. If requestIdleCallback is unavailable, fall back to setTimeout.
  const scheduleButton = () => {
    if (typeof window.requestIdleCallback === 'function') {
      window.requestIdleCallback(createButton);
    } else {
      setTimeout(createButton, 1000);
    }
  };
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', scheduleButton);
  } else {
    scheduleButton();
  }
})();