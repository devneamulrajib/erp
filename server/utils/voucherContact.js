// vouchers.contactId is a foreign key to parties.id. Operational records often
// store Chart of Account IDs (PO suppliers, bill customers) in customerId /
// supplierId. Writing those IDs straight onto a voucher trips vouchers_ibfk_2.
// Resolve a real Party row when one exists; otherwise leave contactId null.

function load(name) {
  try {
    return require(`../models/${name}`);
  } catch {
    return null;
  }
}

function cleanName(value) {
  return String(value || '').trim();
}

function asId(value) {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
}

async function partyById(id, transaction) {
  const Party = load('Party');
  if (!Party || !id) return null;
  return Party.findByPk(id, { attributes: ['id', 'name'], transaction });
}

async function partyByName(name, transaction) {
  const Party = load('Party');
  const clean = cleanName(name);
  if (!Party || !clean) return null;
  return Party.findOne({
    where: { name: clean },
    attributes: ['id', 'name'],
    transaction,
  });
}

async function matchNamedParty(sourceName, candidateId, transaction) {
  const sameId = await partyById(candidateId, transaction);
  if (sameId && cleanName(sameId.name) === cleanName(sourceName)) return sameId.id;
  const named = await partyByName(sourceName, transaction);
  return named ? named.id : null;
}

/** Keep contactId only when that parties.id actually exists. */
async function resolvePartyContactId(rawId, { transaction } = {}) {
  const id = asId(rawId);
  if (!id) return null;
  const party = await partyById(id, transaction);
  return party ? party.id : null;
}

/**
 * Map a Chart of Account / Customer / Party id onto a safe vouchers.contactId.
 * Account IDs are never written unless a Party with the same name exists
 * (or the same id and name, for legacy overlapping rows).
 */
async function resolveVoucherContactId(rawId, { transaction } = {}) {
  const id = asId(rawId);
  if (!id) return null;

  const ChartOfAccount = load('ChartOfAccount');
  const Customer = load('Customer');

  if (ChartOfAccount) {
    const account = await ChartOfAccount.findByPk(id, {
      attributes: ['id', 'name'],
      transaction,
    });
    if (account) return matchNamedParty(account.name, id, transaction);
  }

  if (Customer) {
    const customer = await Customer.findByPk(id, {
      attributes: ['id', 'name'],
      transaction,
    });
    if (customer) return matchNamedParty(customer.name, id, transaction);
  }

  return resolvePartyContactId(id, { transaction });
}

module.exports = {
  resolvePartyContactId,
  resolveVoucherContactId,
};
