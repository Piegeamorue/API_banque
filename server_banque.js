/**
 * =============================================================
 *  STB - Système de Transaction Bancaire
 *  API REST - Node.js / Express
 *  Devoir 304
 * =============================================================
 *
 *  ENDPOINTS IMPLEMENTES :
 *    POST   /api/v1/accounts              -> Créer un compte
 *    GET    /api/v1/accounts              -> Lister tous les comptes
 *    GET    /api/v1/accounts/:id          -> Consulter un compte
 *    POST   /api/v1/accounts/:id/deposit  -> Effectuer un dépôt
 *    POST   /api/v1/accounts/:id/withdraw -> Effectuer un retrait
 *    GET    /api/v1/accounts/:id/transactions -> Historique
 *
 *  LANCER L'API :
 *    npm install express
 *    node server.js
 *
 *  TESTER AVEC CURL :
 *    # Créer un compte
 *    curl -X POST http://localhost:3000/api/v1/accounts \
 *         -H "Content-Type: application/json" \
 *         -d '{"owner": "Alice Martin", "type": "COURANT"}'
 *
 *    # Lister les comptes
 *    curl http://localhost:3000/api/v1/accounts
 * =============================================================
 */

const express = require('express');
const crypto  = require('crypto');

const app  = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());

// ─────────────────────────────────────────────
//  STOCKAGE EN MÉMOIRE (remplacer par une BD)
// ─────────────────────────────────────────────
const db = {
  accounts:     [],   // { id, owner, type, balance, status, createdAt }
  transactions: []    // { id, accountId, type, amount, balanceBefore, balanceAfter, date }
};

// ─────────────────────────────────────────────
//  UTILITAIRES
// ─────────────────────────────────────────────
function generateId() {
  return crypto.randomUUID();
}

function findAccount(id) {
  return db.accounts.find(a => a.id === id);
}

function success(res, data, statusCode = 200) {
  return res.status(statusCode).json({ success: true, data });
}

function error(res, message, statusCode = 400, code = 'ERROR') {
  return res.status(statusCode).json({ success: false, error: { code, message } });
}

function recordTransaction(accountId, type, amount, balanceBefore, balanceAfter) {
  const tx = {
    id:            generateId(),
    accountId,
    type,           // 'DEPOT' ou 'RETRAIT'
    amount,
    balanceBefore,
    balanceAfter,
    date:          new Date().toISOString()
  };
  db.transactions.push(tx);
  return tx;
}

// ─────────────────────────────────────────────
//  RÈGLES MÉTIER
// ─────────────────────────────────────────────
const TYPES_VALIDES   = ['COURANT', 'EPARGNE', 'PROFESSIONNEL'];
const DEPOT_MIN       = 1;
const RETRAIT_MAX     = 10000;

// ─────────────────────────────────────────────
//  ROUTES
// ─────────────────────────────────────────────

/**
 * POST /api/v1/accounts
 * Créer un nouveau compte bancaire
 *
 * Body : { owner: string, type: "COURANT"|"EPARGNE"|"PROFESSIONNEL" }
 */
app.post('/api/v1/accounts', (req, res) => {
  const { owner, type } = req.body;

  // Validation
  if (!owner || typeof owner !== 'string' || owner.trim() === '') {
    return error(res, "Le champ 'owner' (nom du titulaire) est requis.", 400, 'INVALID_INPUT');
  }

  if (!type || !TYPES_VALIDES.includes(type.toUpperCase())) {
    return error(
      res,
      `Le champ 'type' est requis et doit être l'un de : ${TYPES_VALIDES.join(', ')}.`,
      400, 'INVALID_INPUT'
    );
  }

  // Création du compte
  const account = {
    id:        generateId(),
    owner:     owner.trim(),
    type:      type.toUpperCase(),
    balance:   0,
    status:    'ACTIF',
    createdAt: new Date().toISOString()
  };

  db.accounts.push(account);

  console.log(`[COMPTE CREE] ${account.id} - Titulaire: ${account.owner}`);
  return success(res, account, 201);
});


/**
 * GET /api/v1/accounts
 * Lister tous les comptes (avec pagination optionnelle)
 *
 * Query params : ?page=1&limit=10&status=ACTIF
 */
app.get('/api/v1/accounts', (req, res) => {
  const page   = Math.max(1, parseInt(req.query.page  || '1'));
  const limit  = Math.min(100, Math.max(1, parseInt(req.query.limit || '10')));
  const status = req.query.status ? req.query.status.toUpperCase() : null;

  // Filtrage optionnel par statut
  let filtered = db.accounts;
  if (status) {
    filtered = filtered.filter(a => a.status === status);
  }

  // Pagination
  const total  = filtered.length;
  const start  = (page - 1) * limit;
  const items  = filtered.slice(start, start + limit);

  return success(res, {
    accounts: items,
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit)
    }
  });
});


/**
 * GET /api/v1/accounts/:id
 * Consulter un compte spécifique
 */
app.get('/api/v1/accounts/:id', (req, res) => {
  const account = findAccount(req.params.id);
  if (!account) {
    return error(res, `Aucun compte trouvé avec l'identifiant : ${req.params.id}`, 404, 'NOT_FOUND');
  }
  return success(res, account);
});


/**
 * POST /api/v1/accounts/:id/deposit
 * Effectuer un dépôt
 *
 * Body : { amount: number, description?: string }
 */
app.post('/api/v1/accounts/:id/deposit', (req, res) => {
  const account = findAccount(req.params.id);
  if (!account) {
    return error(res, `Compte introuvable : ${req.params.id}`, 404, 'NOT_FOUND');
  }

  if (account.status !== 'ACTIF') {
    return error(res, `Le compte est ${account.status} et ne peut pas recevoir de dépôt.`, 422, 'ACCOUNT_INACTIVE');
  }

  const amount = parseFloat(req.body.amount);
  if (isNaN(amount) || amount < DEPOT_MIN) {
    return error(res, `Le montant du dépôt doit être supérieur ou égal à ${DEPOT_MIN} EUR.`, 400, 'INVALID_AMOUNT');
  }

  const balanceBefore = account.balance;
  account.balance     = parseFloat((account.balance + amount).toFixed(2));

  const tx = recordTransaction(account.id, 'DEPOT', amount, balanceBefore, account.balance);

  console.log(`[DEPOT] Compte ${account.id} | +${amount} EUR | Solde: ${account.balance} EUR`);

  return success(res, {
    transaction: tx,
    account: {
      id:      account.id,
      owner:   account.owner,
      balance: account.balance
    }
  });
});


/**
 * POST /api/v1/accounts/:id/withdraw
 * Effectuer un retrait
 *
 * Body : { amount: number }
 */
app.post('/api/v1/accounts/:id/withdraw', (req, res) => {
  const account = findAccount(req.params.id);
  if (!account) {
    return error(res, `Compte introuvable : ${req.params.id}`, 404, 'NOT_FOUND');
  }

  if (account.status !== 'ACTIF') {
    return error(res, `Le compte est ${account.status} et ne permet pas de retrait.`, 422, 'ACCOUNT_INACTIVE');
  }

  const amount = parseFloat(req.body.amount);
  if (isNaN(amount) || amount <= 0) {
    return error(res, 'Le montant du retrait doit être un nombre positif.', 400, 'INVALID_AMOUNT');
  }

  if (amount > RETRAIT_MAX) {
    return error(
      res,
      `Le montant maximum par retrait est de ${RETRAIT_MAX} EUR.`,
      400, 'AMOUNT_EXCEEDS_LIMIT'
    );
  }

  if (amount > account.balance) {
    return error(
      res,
      `Solde insuffisant. Solde disponible : ${account.balance} EUR. Retrait demandé : ${amount} EUR.`,
      422, 'INSUFFICIENT_FUNDS'
    );
  }

  const balanceBefore = account.balance;
  account.balance     = parseFloat((account.balance - amount).toFixed(2));

  const tx = recordTransaction(account.id, 'RETRAIT', amount, balanceBefore, account.balance);

  console.log(`[RETRAIT] Compte ${account.id} | -${amount} EUR | Solde: ${account.balance} EUR`);

  return success(res, {
    transaction: tx,
    account: {
      id:      account.id,
      owner:   account.owner,
      balance: account.balance
    }
  });
});


/**
 * GET /api/v1/accounts/:id/transactions
 * Historique des transactions d'un compte
 */
app.get('/api/v1/accounts/:id/transactions', (req, res) => {
  const account = findAccount(req.params.id);
  if (!account) {
    return error(res, `Compte introuvable : ${req.params.id}`, 404, 'NOT_FOUND');
  }

  const txs = db.transactions
    .filter(t => t.accountId === req.params.id)
    .sort((a, b) => new Date(b.date) - new Date(a.date)); // Plus récent en premier

  return success(res, { account: { id: account.id, owner: account.owner }, transactions: txs });
});


// ─────────────────────────────────────────────
//  ROUTE DE SANTÉ
// ─────────────────────────────────────────────
app.get('/health', (req, res) => {
  res.json({
    status:    'OK',
    service:   'STB - Système de Transaction Bancaire',
    version:   '1.0.0',
    timestamp: new Date().toISOString(),
    stats: {
      totalAccounts:    db.accounts.length,
      totalTransactions: db.transactions.length
    }
  });
});


// ─────────────────────────────────────────────
//  GESTION DES ERREURS 404
// ─────────────────────────────────────────────
app.use((req, res) => {
  error(res, `Route introuvable : ${req.method} ${req.path}`, 404, 'ROUTE_NOT_FOUND');
});


// ─────────────────────────────────────────────
//  DÉMARRAGE DU SERVEUR
// ─────────────────────────────────────────────
app.listen(PORT, () => {
  console.log('');
  console.log('  ╔══════════════════════════════════════════════╗');
  console.log('  ║   STB - Système de Transaction Bancaire      ║');
  console.log('  ║   API démarrée sur http://localhost:' + PORT + '      ║');
  console.log('  ╚══════════════════════════════════════════════╝');
  console.log('');
  console.log('  Endpoints disponibles :');
  console.log('    POST   /api/v1/accounts');
  console.log('    GET    /api/v1/accounts');
  console.log('    GET    /api/v1/accounts/:id');
  console.log('    POST   /api/v1/accounts/:id/deposit');
  console.log('    POST   /api/v1/accounts/:id/withdraw');
  console.log('    GET    /api/v1/accounts/:id/transactions');
  console.log('    GET    /health');
  console.log('');
});

module.exports = app;
