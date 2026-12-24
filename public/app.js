import { fetchState, setFavorite, signOut, startCollection, UnauthorizedError } from './api.js';
import { showLogin } from './login.js';
import { createPropertyCard, formatEuros } from './property-card.js';
import { selectProperties, VIEWS } from './property-lists.js';

const POLL_INTERVAL_MS = 5000;
const byId = (id) => document.getElementById(id);
const tabs = [...document.querySelectorAll('[data-view]')];
const dateFormat = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeStyle: 'short' });

let state = null;
let view = 'matches';
let pollTimer;

async function refresh() {
  clearTimeout(pollTimer);
  await attempt(async () => {
    state = await fetchState();
    byId('app').hidden = false;
    render();
  });
  if (state?.isCollecting) pollTimer = setTimeout(refresh, POLL_INTERVAL_MS);
}

async function attempt(action) {
  try {
    await action();
    byId('error').hidden = true;
  } catch (error) {
    if (error instanceof UnauthorizedError) return leave();
    byId('app').hidden = false;
    byId('error').textContent = `Action impossible. ${error.message}`;
    byId('error').hidden = false;
  }
}

function leave() {
  clearTimeout(pollTimer);
  state = null;
  byId('app').hidden = true;
  showLogin();
}

function toggleFavorite({ listing, isFavorite }) {
  return attempt(async () => {
    await setFavorite(listing.id, !isFavorite);
    await refresh();
  });
}

function render() {
  const { criteria, properties, isCollecting, sources } = state;
  byId('criteria').textContent =
    `Jusqu’à ${formatEuros(criteria.maxPrice)}, ${criteria.minSurface} m² minimum, terrasse ou balcon`;
  byId('status').textContent = describeStatus(isCollecting, sources);
  byId('refresh').disabled = isCollecting;

  for (const tab of tabs) {
    tab.setAttribute('aria-pressed', String(tab.dataset.view === view));
    tab.querySelector('span').textContent = properties.filter(VIEWS[tab.dataset.view].accepts).length;
  }
  const selection = selectProperties(properties, view, byId('sort').value);
  byId('hint').textContent = VIEWS[view].hint;
  byId('empty').textContent = VIEWS[view].empty;
  byId('empty').hidden = selection.length > 0;
  byId('properties').replaceChildren(...selection.map((property) => createPropertyCard(property, toggleFavorite)));
  byId('sources').replaceChildren(...sources.map(createSourceItem));
}

function describeStatus(isCollecting, sources) {
  if (isCollecting) return 'Recherche en cours, les biens arrivent au fur et à mesure…';
  if (sources.length === 0) return 'Aucune recherche effectuée.';
  const latest = Math.max(...sources.map(({ finishedAt }) => Date.parse(finishedAt)));
  return `Mis à jour le ${dateFormat.format(latest)}`;
}

function createSourceItem({ source, listingCount, error }) {
  const item = document.createElement('li');
  item.textContent = `${source} : ${error ? `échec (${error})` : `${listingCount} annonces lues`}`;
  return item;
}

for (const tab of tabs) {
  tab.addEventListener('click', () => {
    view = tab.dataset.view;
    if (state) render();
    window.scrollTo({ top: 0 });
  });
}
byId('sort').addEventListener('change', () => state && render());
byId('refresh').addEventListener('click', () => attempt(async () => {
  await startCollection();
  state.isCollecting = true;
  render();
  pollTimer = setTimeout(refresh, POLL_INTERVAL_MS);
}));
byId('logout').addEventListener('click', () => attempt(async () => {
  await signOut();
  leave();
}));
refresh();
