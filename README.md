# INV — Démo front-end seulement

Projet minimal d'une application d'investissement front-end uniquement (HTML/CSS/Vanilla JS). Aucun serveur, aucune persistance : tout est stocké en mémoire (volatil). Ouvrir `index.html` dans un navigateur (double-clic) pour utiliser.

## Fichiers
- `index.html` — page principale (ouvrir dans le navigateur)
- `styles.css` — styles
- `utils.js` — fonctions utilitaires (regex modifiable, formatage, id, export/import JSON)
- `app.js` — logique applicative (auth, seed, investissements, retraits, export/import)
- `README.md` — ce document

## Démarrage
1. Double-cliquer sur `index.html` pour ouvrir la page dans un navigateur moderne.
2. À l'ouverture, une modal blanche pleine page demande le numéro de téléphone.

## Authentification (modal)
- Format attendu par défaut : `/^\\+\\d{8,15}$/` (ex : `+2250123456789`). Cette regex est définie dans `utils.js` et peut être modifiée via `setPhoneRegex` si nécessaire.
- Seul le numéro seed `+2250123456789` (défini dans `app.js`) donne accès. Autres numéros : accès refusé (message rouge).

## Seed en mémoire
La session seed est incluse en mémoire dans `app.js` :

```
const SEED_USER = {
  id: "user_session_001",
  name: "Monsieur Tel",
  phone: "+2250123456789",
  email: "monsieur.tel@example.com",
  balance: 2819000,
  investing_total: 0,
  activated: false
};
```

## Investissements
- Durée par défaut : 2 heures (`settings.invest_duration_ms` dans `app.js`). Pour tests, éditez `app.js` et réduisez `invest_duration_ms` (ex: `10*1000` pour 10s).
- Flow : déduire immédiatement le montant, créer investissement en mémoire, scheduler `setTimeout` pour la clôture.
- À clôture : calcul profit = amount * roi_rate, remettre `amount + profit` sur le solde, marquer `status: 'completed'`.
- Logs : `console.log` à chaque étape critique (planification, complétion, erreurs).

## Retrait
- Onglet Retrait : choisir réseau, numéro destinataire (même regex de validation), bénéficiaire et montant.
- Si `user.activated === false` alors le retrait est bloqué et l'utilisateur voit un message avec lien WhatsApp : `https://wa.me/16722750771`.
- Si activé : création d'un objet `withdrawal` en mémoire et débit immédiat du solde (logique choisie).

## Activation (simulation)
- Dans Profil, bouton `Demander activation` : choisir un fichier local (aucun upload réel), la simulation marque `activated = true` en mémoire.

## Export / Import
- `Exporter état` télécharge `state_session_YYYYMMDD_HHMMSS.json` contenant `userSession`, `investments`, `withdrawals`, `settings`.
- `Importer état` permet sélectionner un fichier JSON local et remplace l'état en mémoire (overwrite). Aucun envoi réseau.

## Aucune persistance
Strict : aucune ligne n'utilise `localStorage`, `sessionStorage`, `IndexedDB` ou cookies. Toute tentative de persistance doit rester commentée et justifiée.

## Debug & diagnostic
- Badge `#health` (bas droite) passe à `App mounted` quand l'app est initialisée.
- `#errorPanel` (en haut) affiche stack traces si une erreur JS non gérée survient.
- Si la page paraît blanche : vérifier la présence de `<div id="root"></div>` et que `app.js` est chargé comme `<script type="module" src="app.js"></script>`.
- Console : surveiller `console.log` pour étapes importantes (`seed loaded`, `auth success/fail`, `invest scheduled`, `invest completed`, `withdrawal requested/blocked`, `exported state`, `imported state`).

## Tests d'acceptation
1. Scénario invest :
   - Ouvrir `index.html`, se connecter avec `+2250123456789`.
   - Cliquer `Investir 800 000`.
   - Vérifier que `Solde principal` devient `2 019 000` et `Montant en cours d'investissement` = `800 000`.
   - Pour tester clôture rapide : modifier `invest_duration_ms` à `10000` (10s) dans `app.js`, relancer, et vérifier que le solde augmente de `amount + profit` après l'expiration.

2. Scénario retrait :
   - Tant que `Compte non activé`, tenter un retrait -> bloqué et message WhatsApp.
   - Simuler activation via Profil (uploader fichier) -> `activated=true` -> refaire retrait -> withdrawal créé.

3. Export/Import :
   - Cliquer `Exporter état` -> fichier JSON téléchargé.
   - Recharger la page (cela réinitialise tout car tout est volatile), puis `Importer état` -> choisir le fichier -> l'état en mémoire est restauré.

## Accessibility
- Tous les inputs ont labels.
- Contrôles clavier et focus visibles.

## Remarques techniques
- Timers utilisent `setTimeout`. Dans certains navigateurs, les timers peuvent être throttled en arrière-plan — pour les tests locaux gardez l'onglet actif si nécessaire.
- Un placeholder TradingView est présent (script commenté) — pas de clé requise.

## Dépannage rapide
- Si `#health` reste `loading` : ouvrir DevTools, vérifier erreurs JS et `#errorPanel`.
- Si `#errorPanel` contient `ReferenceError` ou `Cannot read property`, vérifier que `index.html` contient bien `<div id="root"></div>` et que `app.js` est référencé en bas du body.

---
Comportement demandé : Génère maintenant un projet complet front-end uniquement en HTML/CSS/Vanilla-JS avec les fichiers listés, implémente toutes les fonctionnalités (modal auth full-white, seed en mémoire, investissements 2h gérés par timers, retrait bloqué si non activé, export/import JSON, aucune persistance), fournis des logs et un `#errorPanel` pour afficher erreurs runtime, et applique automatiquement les corrections si la page affiche un écran blanc (vérifier root div, script tags, problèmes d'import). Aucune ligne qui stocke des données de façon persistante.
