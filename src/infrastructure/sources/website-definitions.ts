/** Everything specific to one website. Supporting a new one means adding an entry below. */
export interface WebsiteDefinition {
  readonly name: string;
  /** URL of the nth result page, or null past the last one. */
  readonly pageUrl: (page: number) => string | null;
  /** Recognises the path of an advert among the links of a result page. */
  readonly advertPath: RegExp;
}

export const WEBSITES: readonly WebsiteDefinition[] = [
  {
    name: 'Orpi',
    pageUrl: (page) => withPage('https://www.orpi.com/annonces-immobilieres-la-ciotat/vente-appartement/', 'page', page),
    advertPath: /^\/annonce-vente-appartement-[^/]*la-ciotat[^/]*\/?$/,
  },
  {
    name: 'Laforêt',
    pageUrl: singlePage('https://www.laforet.com/ville/achat-appartement-la-ciotat-13600'),
    advertPath: /\/acheter\/la-ciotat\/appartement-[^/]*\d+$/,
  },
  {
    name: 'Foncia',
    pageUrl: singlePage('https://fr.foncia.com/achat/la-ciotat-13600/appartement_3-pieces'),
    advertPath: /^\/achat\/[^/]+\/appartement\/\d+\.htm$/,
  },
  {
    name: 'FNAIM',
    pageUrl: (page) => `https://www.fnaim.fr/liste-annonces-immobilieres/17-acheter-appartement-la-ciotat-13600${page > 1 ? `-page-${page}` : ''}.htm`,
    advertPath: /^\/annonce-immobiliere\/\d+\/[^/]*appartement-la-ciotat[^/]*$/,
  },
  {
    name: 'LeSiteImmo',
    pageUrl: (page) => withPage('https://www.lesiteimmo.com/acheter/appartement-3pieces/la-ciotat-13600', 'page', page),
    advertPath: /^\/acheter\/appartement-[^/]+\/la-ciotat-13600\/\d+$/,
  },
  {
    name: 'ParuVendu',
    pageUrl: (page) => withPage('https://www.paruvendu.fr/immobilier/vente/appartement/la-ciotat-13600/', 'p', page),
    advertPath: /^\/immobilier\/vente\/appartement\/\w*KIVH\w*$/,
  },
];

function singlePage(url: string): WebsiteDefinition['pageUrl'] {
  return (page) => (page === 1 ? url : null);
}

function withPage(url: string, parameter: string, page: number): string {
  return page === 1 ? url : `${url}?${parameter}=${page}`;
}
