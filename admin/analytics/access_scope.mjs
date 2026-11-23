const ROLE_ADMIN = 'admin';
const ROLE_MANAGER = 'manager';
const ROLE_EMPLOYEE = 'employee';

function text(value) {
  return String(value ?? '').trim();
}

function csvText(value) {
  return String(value ?? '');
}

export function normalizeEmail(value) {
  return text(value).toLowerCase();
}

export function accessRole(context = {}) {
  const authorization = context.authorization && typeof context.authorization === 'object'
    ? context.authorization : {};
  const profile = context.profile && typeof context.profile === 'object'
    ? context.profile : {};
  const raw = text(authorization.role || context.accessRole || profile.accessRole || profile.role)
    .toLowerCase();
  if (raw === ROLE_ADMIN || raw.includes('admin')) return ROLE_ADMIN;
  if (raw === ROLE_MANAGER || raw.includes('manager')) return ROLE_MANAGER;
  if (raw === ROLE_EMPLOYEE || raw.includes('employee') || raw === 'user') return ROLE_EMPLOYEE;
  throw new Error('Dashboard access role is missing or invalid');
}

export function authenticatedEmail(context = {}) {
  const auth = context.authContext && typeof context.authContext === 'object'
    ? context.authContext : context;
  return normalizeEmail(auth.email || context.profile?.email);
}

export function parseCsv(input) {
  const source = csvText(input).replace(/^\uFEFF/, '');
  const records = [];
  let row = [];
  let field = '';
  let quoted = false;

  function finishRow() {
    row.push(field);
    field = '';
    if (row.some(value => value !== '')) records.push(row);
    row = [];
  }

  for (let index = 0; index < source.length; index += 1) {
    const character = source[index];
    if (quoted) {
      if (character === '"') {
        if (source[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          quoted = false;
        }
      } else {
        field += character;
      }
      continue;
    }
    if (character === '"' && field.length === 0) {
      quoted = true;
    } else if (character === ',') {
      row.push(field);
      field = '';
    } else if (character === '\r') {
      if (source[index + 1] === '\n') index += 1;
      finishRow();
    } else if (character === '\n') {
      finishRow();
    } else {
      field += character;
    }
  }
  if (quoted) throw new Error('Invalid CSV: unterminated quoted field');
  if (field.length > 0 || row.length > 0) finishRow();
  if (!records.length) return {headers: [], rows: []};
  return {
    headers: records[0].map(value => text(value)),
    rows: records.slice(1),
  };
}

function csvCell(value) {
  const valueText = csvText(value);
  return /[",\r\n]/.test(valueText)
    ? `"${valueText.replaceAll('"', '""')}"`
    : valueText;
}

export function writeCsv(headers, rows) {
  return [headers, ...rows]
    .map(row => row.map(csvCell).join(','))
    .join('\r\n') + '\r\n';
}

function requiredHeader(parsed, name) {
  const index = parsed.headers.indexOf(name);
  if (index === -1) throw new Error(`Users dataset is missing ${name}`);
  return index;
}

function filterEmployeeDataset(content, permittedIds) {
  const parsed = parseCsv(content);
  const employeeIndex = parsed.headers.indexOf('employee_id');
  if (employeeIndex === -1) return content;
  return writeCsv(parsed.headers, parsed.rows.filter(row => permittedIds.has(text(row[employeeIndex]))));
}

export function scopeDatasets(datasets, context = {}) {
  const role = accessRole(context);
  const originalUsers = parseCsv(datasets.users);
  const emailIndex = requiredHeader(originalUsers, 'email');
  const managerEmailIndex = requiredHeader(originalUsers, 'manager_email');
  const employeeIdIndex = requiredHeader(originalUsers, 'employee_id');

  const records = originalUsers.rows.map(row => ({
    row,
    email: normalizeEmail(row[emailIndex]),
    managerEmail: normalizeEmail(row[managerEmailIndex]),
    employeeId: text(row[employeeIdIndex]),
  })).filter(record => record.email && record.employeeId);

  const permittedEmails = new Set();
  if (role === ROLE_ADMIN) {
    records.forEach(record => permittedEmails.add(record.email));
  } else if (role === ROLE_EMPLOYEE) {
    const email = authenticatedEmail(context);
    records.filter(record => record.email === email)
      .forEach(record => permittedEmails.add(record.email));
  } else {
    const children = new Map();
    records.forEach(record => {
      if (!record.managerEmail) return;
      const list = children.get(record.managerEmail) || [];
      list.push(record.email);
      children.set(record.managerEmail, list);
    });
    const root = authenticatedEmail(context);
    const visited = new Set([root]);
    const queue = root ? [root] : [];
    while (queue.length) {
      const managerEmail = queue.shift();
      for (const childEmail of children.get(managerEmail) || []) {
        if (visited.has(childEmail)) continue;
        visited.add(childEmail);
        permittedEmails.add(childEmail);
        queue.push(childEmail);
      }
    }
  }

  const permittedIds = new Set(
    records.filter(record => permittedEmails.has(record.email))
      .map(record => record.employeeId),
  );
  const scopedUsers = writeCsv(
    originalUsers.headers,
    originalUsers.rows.filter(row => permittedIds.has(text(row[employeeIdIndex]))),
  );
  const scopedDatasets = {...datasets, users: scopedUsers};
  for (const name of ['punches', 'approvals', 'activity']) {
    if (typeof scopedDatasets[name] === 'string') {
      scopedDatasets[name] = filterEmployeeDataset(scopedDatasets[name], permittedIds);
    }
  }
  return {
    datasets: scopedDatasets,
    scope: {
      role,
      authenticatedEmail: authenticatedEmail(context),
      employeeIds: [...permittedIds],
      employeeSelectorEnabled: role !== ROLE_EMPLOYEE,
    },
  };
}

