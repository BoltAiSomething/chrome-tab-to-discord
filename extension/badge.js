// The little sign on the extension's button: ON while friends hear the tab, ! when it stopped by itself.
const LOOK = {
  live: { text: 'ON', color: '#1f8b4c' },
  error: { text: '!', color: '#c0392b' },
  none: { text: '', color: '#555555' },
};

chrome.runtime.onMessage.addListener(({ badge }) => {
  const look = LOOK[badge];
  if (!look) return;
  chrome.action.setBadgeText({ text: look.text });
  chrome.action.setBadgeBackgroundColor({ color: look.color });
});
