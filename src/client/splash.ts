import { navigateTo, requestExpandedMode } from '@devvit/web/client';
import type { FeedResponse } from '../shared/api';
import { STRATA } from './strata';

// The feed card (SPEC §6.1): only a tap on Play opens the game; nothing here is tracked.
document.getElementById('start-button')?.addEventListener('click', (e) => {
  requestExpandedMode(e, 'game');
});

const text = (id: string, value: string) => {
  const e = document.getElementById(id);
  if (e) e.textContent = value;
};

// Number, date, players and clue 1. If this fails the card keeps its tagline and Play still works.
void fetch('/api/feed')
  .then(async (r): Promise<FeedResponse | null> => (r.ok ? r.json() : null))
  .then((f) => {
    if (!f) return;
    text('number', `#${f.puzzleNumber}`);
    const date = new Date(f.date).toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'long',
      timeZone: 'UTC',
    });
    const players =
      f.players === 0
        ? 'be the first digger today'
        : `${f.players.toLocaleString('en-GB')} ${f.players === 1 ? 'digger' : 'diggers'} so far`;
    text('meta', `${date} · ${players}`);
    text('clue', f.clue);
    const label = document.getElementById('clue-label');
    if (label) label.hidden = false;
    // A past day's post: today's dig is the one action; your own dig drops to the foot, quiet.
    const todayUrl = f.todayUrl;
    const today = document.getElementById('today-button');
    if (f.closed && todayUrl && today) {
      document.body.classList.add('closed');
      document.getElementById('start-button')?.classList.add('quiet');
      today.addEventListener('click', () => navigateTo(todayUrl));
      today.hidden = false;
    }
    if (f.closed) text('start-button', 'See your dig');
  })
  .catch(() => undefined);

// The cutaway: Dirt to Uranium, each band its stratum's tint with its rock specimen in the wall,
// odd strata on the left, even on the right (frame 20).
document.getElementById('strata')?.append(
  ...STRATA.slice(1).map((s) => {
    const li = document.createElement('li');
    li.style.background = s.tint;
    const rock = document.createElement('img');
    rock.src = `world/${s.art}-rock.svg`;
    rock.alt = '';
    li.append(rock);
    return li;
  })
);
