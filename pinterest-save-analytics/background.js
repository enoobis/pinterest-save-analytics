// background.js
// Service worker responsible for storing board counts and computing
// differences (save events) over time. It listens for messages from
// content scripts containing the latest board data and writes any
// changes to chrome.storage.local.

/* global chrome */

// Maintain in‑memory copies of the data so that repeated invocations of
// handleBoardData don’t need to read from storage on every call. These
// variables are initialised from storage when the service worker starts.
let boardHistory = {};
let events = [];

/**
 * Initialise the in‑memory data structures from chrome.storage.local. This
 * function is called when the service worker loads and also when the
 * extension is installed or updated. If no prior data exists the
 * structures remain empty.
 */
function initialiseFromStorage() {
  chrome.storage.local.get(['boardHistory', 'events'], (data) => {
    boardHistory = data.boardHistory || {};
    events = data.events || [];
  });
}

// Load data immediately when the service worker starts.
initialiseFromStorage();

// Also listen for the onInstalled event to reset our data when the user
// first installs the extension or chooses to reinstall. If the reason is
// "update" we preserve the existing data.
chrome.runtime.onInstalled.addListener((details) => {
  if (details.reason === 'install') {
    boardHistory = {};
    events = [];
    chrome.storage.local.set({ boardHistory, events });
  } else {
    // On update make sure our in‑memory structures reflect stored data
    initialiseFromStorage();
  }
});

/**
 * Handle incoming messages from content scripts. Messages of type
 * 'boardData' are expected to include a `boards` array with the latest
 * counts for each board. For each board we compare the current count
 * against the previously stored count. If there is a difference we record
 * an event with a timestamp, a human friendly date and the magnitude of
 * the change. Positive values indicate new pins have been saved and
 * negative values indicate pins have been removed.
 *
 * The date string is formatted according to the user's locale and time
 * zone (Asia/Bishkek) in dd.mm.yyyy format.
 */
function handleBoardData(message) {
  const boards = message.boards;
  const now = new Date();
  // Format date as dd.mm.yyyy in the Asia/Bishkek time zone. We create a
  // locale string with the correct options to avoid incorrectly using the
  // browser's default locale.
  const options = { timeZone: 'Asia/Bishkek' };
  const tzDate = new Date(now.toLocaleString('en-US', options));
  const dateString = `${String(tzDate.getDate()).padStart(2, '0')}.${String(tzDate.getMonth() + 1).padStart(2, '0')}.${tzDate.getFullYear()}`;
  boards.forEach((board) => {
    const key = board.name;
    const currentCount = board.count;
    const prevCount = boardHistory[key];
    if (typeof prevCount === 'undefined') {
      // If we've never recorded this board before, initialise it but do not
      // create an event. The first scan becomes our baseline.
      boardHistory[key] = currentCount;
    } else if (currentCount !== prevCount) {
      const diff = currentCount - prevCount;
      boardHistory[key] = currentCount;
      events.push({
        timestamp: now.getTime(),
        date: dateString,
        boardName: key,
        diff: diff,
        secret: !!board.secret
      });
    }
  });
  chrome.storage.local.set({ boardHistory, events });
}

// Listen for messages from content scripts.
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message && message.type === 'boardData' && Array.isArray(message.boards)) {
    handleBoardData(message);
  }
  // Return true to indicate we will respond asynchronously (though we do not)
  return false;
});