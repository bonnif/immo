# Immo La Ciotat

Veille immobilière personnelle. Le site rassemble les annonces publiques d'appartements à La Ciotat,
garde celles qui respectent mes critères (T3, 360 000 € maximum, 55 m² minimum, terrasse ou balcon)
et permet de sauvegarder les biens intéressants.

## Démarrer

Node.js 24 ou plus est nécessaire. Il exécute TypeScript directement, sans étape de build.

```sh
npm install
cp .env.example .env   # puis renseigner GLM_API_KEY
npm start              # http://127.0.0.1:4310
```

Le serveur relance une collecte quand la dernière date de plus de 12 heures.

| Commande | Effet |
|---|---|
| `npm run collect` | Lance une collecte sans démarrer le site |
| `npm test` | Tests, sans accès réseau |
| `npm run typecheck` | Vérification des types |

## Architecture

```
src/
  domain/          Règles métier pures : annonce, critères, regroupement des doublons
  application/     Cas d'usage et ports (interfaces)
  infrastructure/  Sites web, API, LLM, SQLite, serveur HTTP
  cli/             Points d'entrée
  composition-root.ts   Seul endroit où les implémentations sont choisies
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
- **Retrait prudent.** Une annonce n'est déclarée retirée qu'après une collecte complète de sa source.

## Sources

Orpi, Laforêt, Foncia, FNAIM, LeSiteImmo et ParuVendu. Le collecteur s'identifie, respecte
`robots.txt` et espace ses requêtes. Les sites qui refusent les robots ne sont pas contournés.

L'API officielle [Stream Estate](https://stream.estate), payante à l'usage, s'active en renseignant
`STREAM_ESTATE_API_KEY`.

Usage personnel : les textes et photos appartiennent aux agences et ne doivent pas être republiés.
