# Immo La Ciotat

Veille immobilière personnelle. Le site rassemble les annonces publiques d'appartements à La Ciotat,
garde celles qui respectent mes critères (T3, 360 000 € maximum, 55 m² minimum, terrasse ou balcon)
et permet de sauvegarder les biens intéressants.

## Démarrer

Node.js 24 ou plus est nécessaire. Il exécute TypeScript directement, sans étape de build.

```sh
npm install
cp .env.example .env   # puis renseigner les valeurs
npm run migrate        # crée les tables
npm start              # http://127.0.0.1:4310
```

| Commande | Effet |
|---|---|
| `npm run collect` | Lance une collecte sans démarrer le site |
| `npm test` | Tests, sans accès réseau |
| `npm run migrate` | Met à jour les tables de la base |
| `npm run typecheck` | Vérification des types |

## Architecture

```
src/
  domain/          Règles métier pures : annonce, critères, regroupement des doublons
  application/     Cas d'usage et ports (interfaces)
  infrastructure/  Sites web, API, LLM, Postgres, API HTTP
  cli/             Points d'entrée
  composition-root.ts   Seul endroit où les implémentations sont choisies
api/               Fonctions Vercel : l'API et la collecte programmée
public/            Interface, en modules JavaScript natifs
```

Les dépendances vont toujours de l'extérieur vers le domaine.

| Principe | Où le voir |
|---|---|
| Responsabilité unique | `PolitePageFetcher` télécharge, `page-parser` analyse, `LlmListingExtractor` interprète |
| Ouvert/fermé | Ajouter un site revient à ajouter une entrée dans `website-definitions.ts` |
| Substitution de Liskov | `WebsiteSource` et `StreamEstateSource` sont interchangeables pour `CollectListings` |
| Ségrégation des interfaces | `ListingReader`, `ListingWriter` et `FavoriteStore` sont séparés |
| Inversion des dépendances | Les cas d'usage ne connaissent que `application/ports.ts` |

## Choix notables

- **LLM pour lire les annonces.** Il évite un analyseur par site. Ses réponses sont validées, un prix
  absent du texte est rejeté, et une page inchangée n'est jamais analysée deux fois.
- **Trois verdicts.** Une annonce qui omet une information est classée « à vérifier », pas rejetée.
- **Doublons visibles.** Les annonces d'un même bien sont regroupées, avec un lien vers chacune.
- **Retrait prudent.** Une annonce n'est déclarée retirée que si toutes les pages de résultats ont été lues.
- **Collecte en temps limité.** Vercel arrête une fonction après 5 minutes. Chaque passage lit d'abord les
  annonces nouvelles, puis les moins récemment relues, et laisse le reste au suivant.
- **Tests sur un vrai Postgres**, embarqué dans le processus grâce à PGlite.

## Mise en ligne

Le site tourne sur Vercel, avec une base Neon. Deux collectes ont lieu chaque jour, vers 7 h et 18 h.
Les données sont protégées par un mot de passe. La session est un cookie signé, `HttpOnly`, valable un an,
et les essais sont limités à 10 par quart d'heure et par adresse.

```sh
vercel deploy --prod
```

## Sources

Orpi, Laforêt, Foncia, FNAIM, LeSiteImmo et ParuVendu. Le collecteur s'identifie, respecte
`robots.txt` et espace ses requêtes. Les sites qui refusent les robots ne sont pas contournés.

L'API officielle [Stream Estate](https://stream.estate), payante à l'usage, s'active en renseignant
`STREAM_ESTATE_API_KEY`.

Usage personnel : les textes et photos appartiennent aux agences et ne doivent pas être republiés.
