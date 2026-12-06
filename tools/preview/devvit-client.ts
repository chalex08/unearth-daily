// Stand-in for @devvit/web/client so the client runs outside Reddit in local preview only.
export const requestExpandedMode = (): void => {
  location.href = '/game.html';
};
export const navigateTo = (url: string): void => console.log('navigateTo', url);
export const showToast = (text: string): void => console.log('toast', text);
