import { pricePerMeter } from './property-lists.js';

const NEW_FOR_MS = 48 * 60 * 60 * 1000;
const euros = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
const decimal = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });

export const formatEuros = (amount) => euros.format(amount);

export function createPropertyCard(property, onToggleFavorite) {
  const { listing, duplicates, isFavorite, isActive } = property;
  const card = document.getElementById('property-card').content.cloneNode(true).firstElementChild;
  const find = (selector) => card.querySelector(selector);

  card.classList.toggle('inactive', !isActive);
  showPhoto(find('img'), listing.imageUrl);

  const favorite = find('.favorite');
  favorite.setAttribute('aria-pressed', String(isFavorite));
  favorite.setAttribute('aria-label', `Favori : ${listing.title}`);
  favorite.addEventListener('click', () => onToggleFavorite(property));

  find('.badges').append(...describeBadges(property).map((text) => element('span', text)));
  find('.price strong').textContent = listing.price ? formatEuros(listing.price) : 'Prix à vérifier';
  const ratio = pricePerMeter(listing);
  find('.price span').textContent = ratio ? `${formatEuros(ratio)}/m²` : '';
  const title = find('h2 a');
  title.textContent = listing.title;
  title.href = listing.url;
  find('.facts').textContent = describeFacts(listing);
  find('.summary').textContent = listing.summary ?? '';
  find('.links').append(describeSource(listing), ...duplicates.flatMap((other) => [' · ', sourceLink(other)]));
  return card;
}

function showPhoto(image, url) {
  if (!url) return image.remove();
  image.addEventListener('error', () => image.remove());
  image.src = url;
}

function describeBadges({ listing, isActive }) {
  const [previous, current] = listing.priceHistory.slice(-2);
  return [
    !isActive && 'Annonce retirée',
    isActive && listing.saleStatus === 'under_offer' && 'Sous compromis',
    isActive && Date.now() - Date.parse(listing.firstSeenAt) < NEW_FOR_MS && 'Nouveau',
    current && current.price < previous.price && `Baisse de ${formatEuros(previous.price - current.price)}`,
  ].filter(Boolean);
}

function describeFacts(listing) {
  return [
    listing.surface && `${decimal.format(listing.surface)} m²`,
    listing.rooms && `${listing.rooms} pièces`,
    listing.hasTerrace && 'terrasse',
    listing.hasBalcony && 'balcon',
    listing.floor !== null && (listing.floor === 0 ? 'rez-de-chaussée' : `étage ${listing.floor}`),
    listing.hasElevator && 'ascenseur',
    listing.hasParking && 'parking',
    listing.energyClass && `DPE ${listing.energyClass}`,
    listing.neighbourhood,
  ].filter(Boolean).join(' · ');
}

function describeSource(listing) {
  const fragment = document.createDocumentFragment();
  fragment.append(listing.agency ? `${listing.agency}, via ` : 'Via ', sourceLink(listing));
  return fragment;
}

function sourceLink({ url, source }) {
  const link = element('a', source);
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  return link;
}

function element(tag, text) {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}
